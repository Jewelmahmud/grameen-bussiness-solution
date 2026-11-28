namespace GrameenPOS.Models;

public class HeldBill
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string Label { get; set; } = string.Empty;
    public DateTime HeldAt { get; set; } = DateTime.Now;
    public List<CartItem> Items { get; set; } = new();
    public string DiscountType { get; set; } = "None";
    public decimal DiscountValue { get; set; }
    public string? CustomerName { get; set; }
    public string? CustomerPhone { get; set; }
}
