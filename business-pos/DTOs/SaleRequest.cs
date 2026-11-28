using System.Text.Json.Serialization;

namespace GrameenPOS.DTOs;

public class SerialCaptureDto
{
    [JsonPropertyName("serial_number")]
    public string? SerialNumber { get; set; }

    [JsonPropertyName("imei")]
    public string? Imei { get; set; }
}

public class CustomerInfoDto
{
    [JsonPropertyName("name")]
    public string? Name { get; set; }

    [JsonPropertyName("phone")]
    public string? Phone { get; set; }
}

public class SaleRequest
{
    [JsonPropertyName("client_uuid")]
    public string? ClientUuid { get; set; }

    [JsonPropertyName("items")]
    public List<SaleItemDto> Items { get; set; } = new();

    [JsonPropertyName("subtotal")]
    public decimal Subtotal { get; set; }

    [JsonPropertyName("discount_amount")]
    public decimal DiscountAmount { get; set; }

    [JsonPropertyName("tax_amount")]
    public decimal TaxAmount { get; set; }

    [JsonPropertyName("total_amount")]
    public decimal TotalAmount { get; set; }

    [JsonPropertyName("payment_method")]
    public string PaymentMethod { get; set; } = "cash";

    [JsonPropertyName("payment_type")]
    public string PaymentType
    {
        get => PaymentMethod;
        set => PaymentMethod = value;
    }

    [JsonPropertyName("cashier_id")]
    public string? CashierId { get; set; }

    [JsonPropertyName("customer_info")]
    public CustomerInfoDto? CustomerInfo { get; set; }

    [JsonPropertyName("channel")]
    public string Channel { get; set; } = "pos";

    [JsonPropertyName("notes")]
    public string? Notes { get; set; }
}

public class SaleItemDto
{
    [JsonPropertyName("product_id")]
    public string ProductId { get; set; } = string.Empty;

    [JsonPropertyName("quantity")]
    public int Quantity { get; set; }

    [JsonPropertyName("price")]
    public decimal Price { get; set; }

    [JsonPropertyName("serials")]
    public List<SerialCaptureDto> Serials { get; set; } = new();
}
