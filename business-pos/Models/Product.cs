namespace GrameenPOS.Models;

public class Product
{
    public string Id { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Sku { get; set; } = string.Empty;
    public string Barcode { get; set; } = string.Empty;
    public decimal Price { get; set; }
    public int Stock { get; set; }
    public string ImageUrl { get; set; } = string.Empty;
    public bool HasWarranty { get; set; }
    public int? WarrantyPeriod { get; set; }
    public bool RequiresSerial { get; set; }
    public string? BatchNumber { get; set; }
    public string? ExpiryDate { get; set; }
    public bool IsActive { get; set; } = true;
    public string? UpdatedAt { get; set; }
}
