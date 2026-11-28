using GrameenPOS.DTOs;
using GrameenPOS.Models;

namespace GrameenPOS.Services;

public static class PosSyncEngine
{
    public static Product MapDeltaProduct(PosDeltaProductDto dto)
    {
        return new Product
        {
            Id = dto.ProductUuid,
            Name = dto.Name ?? string.Empty,
            Sku = dto.Sku ?? string.Empty,
            Barcode = dto.Barcode ?? string.Empty,
            Price = dto.SellingPrice,
            Stock = (int)Math.Floor(dto.StockQuantity),
            ImageUrl = dto.PrimaryImageUrl ?? string.Empty,
            HasWarranty = dto.HasWarranty,
            WarrantyPeriod = dto.WarrantyPeriod,
            RequiresSerial = dto.RequiresSerial,
            BatchNumber = dto.BatchNumber,
            ExpiryDate = dto.ExpiryDate,
            IsActive = dto.IsActive,
            UpdatedAt = dto.UpdatedAt
        };
    }

    public static SaleRequest BuildSaleRequest(Sale sale)
    {
        var subtotal = sale.Subtotal > 0
            ? sale.Subtotal
            : sale.Items.Sum(i => (i.Product?.Price ?? 0m) * i.Quantity);

        var request = new SaleRequest
        {
            ClientUuid = string.IsNullOrWhiteSpace(sale.ClientUuid) ? sale.Id : sale.ClientUuid,
            Subtotal = Math.Round(subtotal, 2),
            DiscountAmount = Math.Round(sale.DiscountAmount, 2),
            TaxAmount = Math.Round(sale.TaxAmount, 2),
            TotalAmount = Math.Round(sale.TotalAmount, 2),
            PaymentMethod = NormalizePaymentMethod(sale.PaymentType),
            CashierId = sale.CashierId,
            Channel = "pos",
            Notes = sale.IsSynced ? null : "offline_sync",
            Items = sale.Items.Select(i => new SaleItemDto
            {
                ProductId = i.Product?.Id ?? string.Empty,
                Quantity = i.Quantity,
                Price = i.Product?.Price ?? 0m,
                Serials = SerialCaptureHelper.BuildSerialDtos(i.SerialNumbers)
            }).ToList()
        };

        if (!string.IsNullOrWhiteSpace(sale.CustomerName) || !string.IsNullOrWhiteSpace(sale.CustomerPhone))
        {
            request.CustomerInfo = new CustomerInfoDto
            {
                Name = sale.CustomerName,
                Phone = sale.CustomerPhone
            };
        }

        return request;
    }

    public static string NormalizePaymentMethod(string? raw)
    {
        return (raw ?? "cash").Trim().ToLowerInvariant() switch
        {
            "cash" => "cash",
            "card" => "card",
            "bkash" => "bkash",
            "nagad" => "nagad",
            "rocket" => "rocket",
            "mobile_banking" or "mobile" => "mobile_banking",
            "credit" or "halkhata" or "due" => "halkhata",
            var other => string.IsNullOrWhiteSpace(other) ? "cash" : other
        };
    }

    public static (int synced, int failed) ApplyBatchResults(List<Sale> pendingSales, PosBatchSyncResponse response)
    {
        int synced = 0;
        int failed = 0;

        var byClient = pendingSales.ToDictionary(
            s => string.IsNullOrWhiteSpace(s.ClientUuid) ? s.Id : s.ClientUuid,
            s => s,
            StringComparer.OrdinalIgnoreCase);

        for (int i = 0; i < response.Results.Count; i++)
        {
            var item = response.Results[i];
            Sale? target = null;

            if (!string.IsNullOrWhiteSpace(item.ClientUuid) && byClient.TryGetValue(item.ClientUuid, out var matched))
            {
                target = matched;
            }
            else if (i < pendingSales.Count)
            {
                target = pendingSales[i];
            }

            if (target == null) continue;

            if (item.Success)
            {
                target.IsSynced = true;
                target.SyncStatus = "Synced";
                target.LastSyncError = null;
                target.ServerOrderUuid = item.OrderUuid;
                target.ServerOrderNumber = item.OrderNumber;
                synced++;
            }
            else
            {
                target.IsSynced = false;
                target.SyncStatus = "Failed";
                target.RetryCount++;
                target.LastSyncError = item.Error ?? "সিঙ্ক ব্যর্থ হয়েছে";
                failed++;
            }
        }

        return (synced, failed);
    }
}
