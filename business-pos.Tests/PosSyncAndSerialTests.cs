using GrameenPOS.DTOs;
using GrameenPOS.Models;
using GrameenPOS.Services;
using Xunit;

namespace GrameenPOS.Tests;

public class PosSyncAndSerialTests
{
    [Fact]
    public void ParseSerialInput_SplitsByNewlineCommaAndNormalizesImeiDashes()
    {
        var parsed = SerialCaptureHelper.ParseSerialInput("356938-035643-809,\n SN-ABC-01 ;  ");
        Assert.Equal(2, parsed.Count);
        Assert.Equal("356938035643809", parsed[0]);
        Assert.Equal("SN-ABC-01", parsed[1]);
    }

    [Fact]
    public void BuildSerialDtos_Distinguishes15DigitImeiFromAlphanumericSerial()
    {
        var dtos = SerialCaptureHelper.BuildSerialDtos(new[] { "356938035643809", "SN-X1-9988" });
        Assert.Equal(2, dtos.Count);
        Assert.Equal("356938035643809", dtos[0].Imei);
        Assert.Null(dtos[0].SerialNumber);
        Assert.Equal("SN-X1-9988", dtos[1].SerialNumber);
        Assert.Null(dtos[1].Imei);
    }

    [Fact]
    public void ValidateCartSerials_CatchesMissingAndDuplicateSerials()
    {
        var phone = new Product { Id = "p1", Name = "Test Phone X1", Price = 15000m, RequiresSerial = true };
        var item = new CartItem(phone, 2) { SerialNumbers = new List<string> { "356938035643809" } };

        var missingErrors = SerialCaptureHelper.ValidateCartSerials(new[] { item });
        Assert.Single(missingErrors);
        Assert.Contains("2টি", missingErrors[0]);

        item.SerialNumbers = new List<string> { "356938035643809", "356938-035643-809" };
        var dupErrors = SerialCaptureHelper.ValidateCartSerials(new[] { item });
        Assert.Single(dupErrors);
        Assert.Contains("ডুপ্লিকেট", dupErrors[0]);

        item.SerialNumbers = new List<string> { "356938035643809", "356938035643810" };
        Assert.Empty(SerialCaptureHelper.ValidateCartSerials(new[] { item }));
    }

    [Fact]
    public void BuildSaleRequest_IncludesClientUuidExactTotalsSerialsAndCustomerInfo()
    {
        var phone = new Product { Id = "11111111-1111-4111-8111-111111111111", Name = "Phone", Price = 15000m, RequiresSerial = true };
        var sale = new Sale
        {
            Id = "local-1",
            ClientUuid = "c1111111-1111-4111-8111-111111111111",
            Subtotal = 15000m,
            DiscountAmount = 500m,
            TaxAmount = 0m,
            TotalAmount = 14500m,
            PaymentType = "Credit",
            CustomerName = "Rahim",
            CustomerPhone = "01711000001",
            Items = new List<CartItem>
            {
                new CartItem(phone, 1) { SerialNumbers = new List<string> { "356938035643809" } }
            }
        };

        var req = PosSyncEngine.BuildSaleRequest(sale);
        Assert.Equal("c1111111-1111-4111-8111-111111111111", req.ClientUuid);
        Assert.Equal(15000m, req.Subtotal);
        Assert.Equal(500m, req.DiscountAmount);
        Assert.Equal(14500m, req.TotalAmount);
        Assert.Equal("halkhata", req.PaymentMethod);
        Assert.Equal("01711000001", req.CustomerInfo?.Phone);
        Assert.Single(req.Items[0].Serials);
        Assert.Equal("356938035643809", req.Items[0].Serials[0].Imei);
    }

    [Fact]
    public void ApplyBatchResults_MatchesByClientUuidMarksSyncedAndTracksFailures()
    {
        var s1 = new Sale { Id = "1", ClientUuid = "c-1", TotalAmount = 100m };
        var s2 = new Sale { Id = "2", ClientUuid = "c-2", TotalAmount = 200m };
        var s3 = new Sale { Id = "3", ClientUuid = "c-3", TotalAmount = 300m };

        var response = new PosBatchSyncResponse
        {
            Success = true,
            Created = 1,
            Duplicates = 1,
            Failed = 1,
            Results = new List<PosBatchSyncItemResult>
            {
                new() { Success = true, Duplicate = false, ClientUuid = "c-1", OrderUuid = "o-1", OrderNumber = "POS-001" },
                new() { Success = true, Duplicate = true, ClientUuid = "c-2", OrderUuid = "o-2", OrderNumber = "POS-002" },
                new() { Success = false, ClientUuid = "c-3", Error = "সিরিয়াল নম্বর প্রয়োজন" }
            }
        };

        var (synced, failed) = PosSyncEngine.ApplyBatchResults(new List<Sale> { s1, s2, s3 }, response);
        Assert.Equal(2, synced);
        Assert.Equal(1, failed);

        Assert.True(s1.IsSynced);
        Assert.Equal("POS-001", s1.ServerOrderNumber);
        Assert.True(s2.IsSynced);
        Assert.Equal("POS-002", s2.ServerOrderNumber);
        Assert.False(s3.IsSynced);
        Assert.Equal("Failed", s3.SyncStatus);
        Assert.Equal(1, s3.RetryCount);
        Assert.Equal("সিরিয়াল নম্বর প্রয়োজন", s3.LastSyncError);
    }

    [Fact]
    public void MapDeltaProduct_PreservesWarrantySerialAndExpiryMetadata()
    {
        var dto = new PosDeltaProductDto
        {
            ProductUuid = "p-1",
            Name = "Test Phone X1",
            Sku = "PH-X1",
            Barcode = "890123",
            SellingPrice = 15000m,
            StockQuantity = 7m,
            HasWarranty = true,
            WarrantyPeriod = 12,
            RequiresSerial = true,
            BatchNumber = "B-2026",
            ExpiryDate = "2027-12-31",
            IsActive = true
        };

        var p = PosSyncEngine.MapDeltaProduct(dto);
        Assert.Equal("p-1", p.Id);
        Assert.Equal("PH-X1", p.Sku);
        Assert.True(p.HasWarranty);
        Assert.Equal(12, p.WarrantyPeriod);
        Assert.True(p.RequiresSerial);
        Assert.Equal("B-2026", p.BatchNumber);
        Assert.Equal("2027-12-31", p.ExpiryDate);
        Assert.Equal(7, p.Stock);
    }
}
