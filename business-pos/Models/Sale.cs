namespace GrameenPOS.Models;

public class Sale
{
    public string Id { get; set; } = string.Empty;
    public string ClientUuid { get; set; } = Guid.NewGuid().ToString();
    public string? BusinessUuid { get; set; }
    public List<CartItem> Items { get; set; } = new();
    public decimal Subtotal { get; set; }
    public decimal DiscountAmount { get; set; }
    public decimal TaxAmount { get; set; }
    public decimal TotalAmount { get; set; }
    public string PaymentType { get; set; } = string.Empty; // cash / card / mobile_banking / credit
    public DateTime Timestamp { get; set; }
    public string? CashierId { get; set; }
    public string? CustomerName { get; set; }
    public string? CustomerPhone { get; set; }
    public bool IsSynced { get; set; } = false;
    public string SyncStatus { get; set; } = "Pending"; // Pending | Synced | Failed
    public int RetryCount { get; set; } = 0;
    public string? LastSyncError { get; set; }
    public string? ServerOrderUuid { get; set; }
    public string? ServerOrderNumber { get; set; }
}
