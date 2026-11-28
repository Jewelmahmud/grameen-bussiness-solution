using GrameenPOS.DTOs;
using GrameenPOS.Models;

namespace GrameenPOS.Services.Interfaces;

public interface IApiService
{
    Task<LoginResponse?> LoginAsync(LoginRequest request);
    Task<bool> LogoutAsync();
    Task<List<Product>> GetProductsAsync();
    Task<Product?> GetProductByBarcodeAsync(string barcode);
    Task<PosSaleCreateResult> CreateSaleAsync(SaleRequest sale);
    Task<PosBatchSyncResponse?> SyncOfflineSalesAsync(List<Sale> sales);
    Task<PosDeltaDataDto?> PullDeltaAsync(string? sinceCursor = null, int limit = 200);
    Task<PosSyncStatusDto?> GetSyncStatusAsync();
    Task<PosSessionDto?> GetCurrentSessionAsync();
    Task<PosSessionDto?> OpenSessionAsync(decimal openingBalance, string? deviceId = null, string? notes = null);
    Task<bool> CloseSessionAsync(string sessionUuid, decimal closingBalance, string? notes = null);
}
