using System.Text.Json.Serialization;

namespace GrameenPOS.DTOs;

public class ApiEnvelope<T>
{
    [JsonPropertyName("success")]
    public bool Success { get; set; }

    [JsonPropertyName("data")]
    public T? Data { get; set; }

    [JsonPropertyName("message")]
    public string? Message { get; set; }
}

public class PosSaleResponseDto
{
    [JsonPropertyName("order_uuid")]
    public string? OrderUuid { get; set; }

    [JsonPropertyName("order_number")]
    public string? OrderNumber { get; set; }

    [JsonPropertyName("duplicate")]
    public bool Duplicate { get; set; }
}

public class PosSaleCreateResult
{
    public bool Success { get; set; }
    public bool Duplicate { get; set; }
    public string? OrderUuid { get; set; }
    public string? OrderNumber { get; set; }
    public string? ErrorMessage { get; set; }
}

public class PosBatchSyncItemResult
{
    [JsonPropertyName("success")]
    public bool Success { get; set; }

    [JsonPropertyName("duplicate")]
    public bool Duplicate { get; set; }

    [JsonPropertyName("client_uuid")]
    public string? ClientUuid { get; set; }

    [JsonPropertyName("order_uuid")]
    public string? OrderUuid { get; set; }

    [JsonPropertyName("order_number")]
    public string? OrderNumber { get; set; }

    [JsonPropertyName("error")]
    public string? Error { get; set; }
}

public class PosBatchSyncResponse
{
    [JsonPropertyName("success")]
    public bool Success { get; set; }

    [JsonPropertyName("created")]
    public int Created { get; set; }

    [JsonPropertyName("duplicates")]
    public int Duplicates { get; set; }

    [JsonPropertyName("failed")]
    public int Failed { get; set; }

    [JsonPropertyName("results")]
    public List<PosBatchSyncItemResult> Results { get; set; } = new();

    [JsonPropertyName("message")]
    public string? Message { get; set; }
}

public class PosDeltaProductDto
{
    [JsonPropertyName("product_uuid")]
    public string ProductUuid { get; set; } = string.Empty;

    [JsonPropertyName("name")]
    public string Name { get; set; } = string.Empty;

    [JsonPropertyName("sku")]
    public string? Sku { get; set; }

    [JsonPropertyName("barcode")]
    public string? Barcode { get; set; }

    [JsonPropertyName("selling_price")]
    public decimal SellingPrice { get; set; }

    [JsonPropertyName("stock_quantity")]
    public decimal StockQuantity { get; set; }

    [JsonPropertyName("primary_image_url")]
    public string? PrimaryImageUrl { get; set; }

    [JsonPropertyName("has_warranty")]
    public bool HasWarranty { get; set; }

    [JsonPropertyName("warranty_period")]
    public int? WarrantyPeriod { get; set; }

    [JsonPropertyName("requires_serial")]
    public bool RequiresSerial { get; set; }

    [JsonPropertyName("batch_number")]
    public string? BatchNumber { get; set; }

    [JsonPropertyName("expiry_date")]
    public string? ExpiryDate { get; set; }

    [JsonPropertyName("is_active")]
    public bool IsActive { get; set; } = true;

    [JsonPropertyName("updated_at")]
    public string? UpdatedAt { get; set; }
}

public class PosDeltaDataDto
{
    [JsonPropertyName("server_time")]
    public string? ServerTime { get; set; }

    [JsonPropertyName("cursor")]
    public string? Cursor { get; set; }

    [JsonPropertyName("has_more")]
    public bool HasMore { get; set; }

    [JsonPropertyName("products")]
    public List<PosDeltaProductDto> Products { get; set; } = new();
}

public class PosSessionDto
{
    [JsonPropertyName("session_uuid")]
    public string SessionUuid { get; set; } = string.Empty;

    [JsonPropertyName("session_number")]
    public string SessionNumber { get; set; } = string.Empty;

    [JsonPropertyName("warehouse_uuid")]
    public string? WarehouseUuid { get; set; }

    [JsonPropertyName("opening_time")]
    public string? OpeningTime { get; set; }

    [JsonPropertyName("opening_balance")]
    public decimal OpeningBalance { get; set; }

    [JsonPropertyName("status")]
    public string Status { get; set; } = "open";
}

public class PosSyncStatusDto
{
    [JsonPropertyName("business_uuid")]
    public string BusinessUuid { get; set; } = string.Empty;

    [JsonPropertyName("name")]
    public string Name { get; set; } = string.Empty;

    [JsonPropertyName("server_time")]
    public string? ServerTime { get; set; }

    [JsonPropertyName("product_count")]
    public int ProductCount { get; set; }

    [JsonPropertyName("customer_count")]
    public int CustomerCount { get; set; }

    [JsonPropertyName("active_session")]
    public PosSessionDto? ActiveSession { get; set; }
}
