using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using GrameenPOS.DTOs;
using GrameenPOS.Models;
using GrameenPOS.Services.Interfaces;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace GrameenPOS.Services;

public class ApiService : IApiService
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNameCaseInsensitive = true
    };

    private readonly HttpClient _httpClient;
    private readonly ILogger<ApiService> _logger;
    private readonly string _baseUrl;
    private readonly IAuthService _authService;
    private readonly LocalSettingsService _settingsService;

    public ApiService(
        HttpClient httpClient,
        ILogger<ApiService> logger,
        IConfiguration configuration,
        IAuthService authService,
        LocalSettingsService settingsService)
    {
        _httpClient = httpClient;
        _logger = logger;
        _baseUrl = (configuration["ApiBaseUrl"] ?? "http://localhost:3040").TrimEnd('/');
        _authService = authService;
        _settingsService = settingsService;
    }

    private void ApplyAuthAndScopeHeaders()
    {
        var token = _authService.CurrentUser?.AccessToken;
        if (!string.IsNullOrWhiteSpace(token))
        {
            _httpClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        }

        _httpClient.DefaultRequestHeaders.Remove("X-Business-Id");
        var businessId = _settingsService.GetSettings()?.ActiveBusinessId;
        if (!string.IsNullOrWhiteSpace(businessId))
        {
            _httpClient.DefaultRequestHeaders.Add("X-Business-Id", businessId);
        }
    }

    public async Task<LoginResponse?> LoginAsync(LoginRequest request)
    {
        try
        {
            _logger.LogInformation("Attempting login for email: {Email}", request.Email);
            var response = await _httpClient.PostAsJsonAsync($"{_baseUrl}/api/v1/auth/login", request);

            if (response.IsSuccessStatusCode)
            {
                var loginResponse = await response.Content.ReadFromJsonAsync<LoginResponse>(JsonOptions);
                if (loginResponse != null && loginResponse.Success && loginResponse.Tokens != null)
                {
                    _httpClient.DefaultRequestHeaders.Authorization =
                        new AuthenticationHeaderValue("Bearer", loginResponse.Tokens.AccessToken);
                }
                return loginResponse;
            }

            var errorContent = await response.Content.ReadAsStringAsync();
            _logger.LogWarning("Login failed with status {StatusCode}: {Error}", response.StatusCode, errorContent);
            try
            {
                var errorJson = JsonSerializer.Deserialize<JsonElement>(errorContent);
                if (errorJson.TryGetProperty("message", out var messageProp))
                {
                    return new LoginResponse
                    {
                        Success = false,
                        Message = messageProp.GetString() ?? "Login failed"
                    };
                }
            }
            catch
            {
                // Ignore JSON parse error
            }
            return null;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error during login");
            return null;
        }
    }

    public async Task<bool> LogoutAsync()
    {
        try
        {
            ApplyAuthAndScopeHeaders();
            var response = await _httpClient.PostAsync($"{_baseUrl}/api/v1/auth/logout", null);
            _httpClient.DefaultRequestHeaders.Authorization = null;
            _httpClient.DefaultRequestHeaders.Remove("X-Business-Id");

            if (response.IsSuccessStatusCode)
            {
                var logoutResponse = await response.Content.ReadFromJsonAsync<JsonElement>();
                return logoutResponse.TryGetProperty("success", out var successProp) && successProp.GetBoolean();
            }
            return false;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error during logout");
            _httpClient.DefaultRequestHeaders.Authorization = null;
            return false;
        }
    }

    public async Task<List<Product>> GetProductsAsync()
    {
        try
        {
            ApplyAuthAndScopeHeaders();
            var response = await _httpClient.GetAsync($"{_baseUrl}/api/v1/pos/products?limit=200");
            response.EnsureSuccessStatusCode();
            var envelope = await response.Content.ReadFromJsonAsync<ApiEnvelope<List<PosDeltaProductDto>>>(JsonOptions);
            return envelope?.Data?.Select(PosSyncEngine.MapDeltaProduct).ToList() ?? new List<Product>();
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error fetching POS products");
            return new List<Product>();
        }
    }

    public async Task<Product?> GetProductByBarcodeAsync(string barcode)
    {
        try
        {
            ApplyAuthAndScopeHeaders();
            var encoded = Uri.EscapeDataString(barcode);
            var response = await _httpClient.GetAsync($"{_baseUrl}/api/v1/pos/products/barcode/{encoded}");
            if (!response.IsSuccessStatusCode) return null;
            var envelope = await response.Content.ReadFromJsonAsync<ApiEnvelope<PosDeltaProductDto>>(JsonOptions);
            return envelope?.Data != null ? PosSyncEngine.MapDeltaProduct(envelope.Data) : null;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error fetching product by barcode");
            return null;
        }
    }

    public async Task<PosSaleCreateResult> CreateSaleAsync(SaleRequest sale)
    {
        try
        {
            ApplyAuthAndScopeHeaders();
            var response = await _httpClient.PostAsJsonAsync($"{_baseUrl}/api/v1/sales/pos", sale);
            var envelope = await response.Content.ReadFromJsonAsync<ApiEnvelope<PosSaleResponseDto>>(JsonOptions);

            if (response.IsSuccessStatusCode && envelope?.Success == true)
            {
                return new PosSaleCreateResult
                {
                    Success = true,
                    Duplicate = envelope.Data?.Duplicate ?? false,
                    OrderUuid = envelope.Data?.OrderUuid,
                    OrderNumber = envelope.Data?.OrderNumber
                };
            }

            return new PosSaleCreateResult
            {
                Success = false,
                ErrorMessage = envelope?.Message ?? $"HTTP {(int)response.StatusCode}"
            };
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error creating POS sale");
            return new PosSaleCreateResult
            {
                Success = false,
                ErrorMessage = ex.Message
            };
        }
    }

    public async Task<PosBatchSyncResponse?> SyncOfflineSalesAsync(List<Sale> sales)
    {
        try
        {
            if (sales.Count == 0) return new PosBatchSyncResponse { Success = true };

            ApplyAuthAndScopeHeaders();
            var payload = new
            {
                sales = sales.Select(PosSyncEngine.BuildSaleRequest).ToList()
            };

            var response = await _httpClient.PostAsJsonAsync($"{_baseUrl}/api/v1/pos/sync/offline-sales", payload);
            if (!response.IsSuccessStatusCode && (int)response.StatusCode != 207)
            {
                _logger.LogWarning("Offline sales sync returned HTTP {StatusCode}", response.StatusCode);
                return null;
            }

            return await response.Content.ReadFromJsonAsync<PosBatchSyncResponse>(JsonOptions);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error syncing offline sales");
            return null;
        }
    }

    public async Task<PosDeltaDataDto?> PullDeltaAsync(string? sinceCursor = null, int limit = 200)
    {
        try
        {
            ApplyAuthAndScopeHeaders();
            var query = $"?limit={limit}";
            if (!string.IsNullOrWhiteSpace(sinceCursor))
            {
                query += $"&since={Uri.EscapeDataString(sinceCursor)}";
            }
            var response = await _httpClient.GetAsync($"{_baseUrl}/api/v1/pos/sync/delta{query}");
            if (!response.IsSuccessStatusCode) return null;
            var envelope = await response.Content.ReadFromJsonAsync<ApiEnvelope<PosDeltaDataDto>>(JsonOptions);
            return envelope?.Data;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error pulling POS delta sync");
            return null;
        }
    }

    public async Task<PosSyncStatusDto?> GetSyncStatusAsync()
    {
        try
        {
            ApplyAuthAndScopeHeaders();
            var response = await _httpClient.GetAsync($"{_baseUrl}/api/v1/pos/sync/status");
            if (!response.IsSuccessStatusCode) return null;
            var envelope = await response.Content.ReadFromJsonAsync<ApiEnvelope<PosSyncStatusDto>>(JsonOptions);
            return envelope?.Data;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error fetching POS sync status");
            return null;
        }
    }

    public async Task<PosSessionDto?> GetCurrentSessionAsync()
    {
        try
        {
            ApplyAuthAndScopeHeaders();
            var response = await _httpClient.GetAsync($"{_baseUrl}/api/v1/pos/sessions/current");
            if (!response.IsSuccessStatusCode) return null;
            var envelope = await response.Content.ReadFromJsonAsync<ApiEnvelope<PosSessionDto>>(JsonOptions);
            return envelope?.Data;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error fetching current POS session");
            return null;
        }
    }

    public async Task<PosSessionDto?> OpenSessionAsync(decimal openingBalance, string? deviceId = null, string? notes = null)
    {
        try
        {
            ApplyAuthAndScopeHeaders();
            var body = new
            {
                opening_balance = openingBalance,
                device_id = deviceId ?? Environment.MachineName,
                client_type = "desktop",
                notes
            };
            var response = await _httpClient.PostAsJsonAsync($"{_baseUrl}/api/v1/pos/sessions/open", body);
            if (!response.IsSuccessStatusCode) return null;
            var envelope = await response.Content.ReadFromJsonAsync<ApiEnvelope<PosSessionDto>>(JsonOptions);
            return envelope?.Data;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error opening POS session");
            return null;
        }
    }

    public async Task<bool> CloseSessionAsync(string sessionUuid, decimal closingBalance, string? notes = null)
    {
        try
        {
            ApplyAuthAndScopeHeaders();
            var body = new
            {
                closing_balance = closingBalance,
                notes
            };
            var response = await _httpClient.PostAsJsonAsync($"{_baseUrl}/api/v1/pos/sessions/{sessionUuid}/close", body);
            return response.IsSuccessStatusCode;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error closing POS session");
            return false;
        }
    }
}
