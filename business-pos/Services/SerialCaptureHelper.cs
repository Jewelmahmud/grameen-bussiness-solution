using System.Text.RegularExpressions;
using GrameenPOS.DTOs;
using GrameenPOS.Models;

namespace GrameenPOS.Services;

public static class SerialCaptureHelper
{
    private static readonly Regex DigitsOnly = new(@"^\d{15}$", RegexOptions.Compiled);
    private static readonly Regex Separator = new(@"[\r\n,;]+", RegexOptions.Compiled);

    public static string NormalizeCode(string raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return string.Empty;
        var trimmed = raw.Trim();
        var compact = trimmed.Replace("-", string.Empty).Replace(" ", string.Empty);
        return DigitsOnly.IsMatch(compact) ? compact : trimmed;
    }

    public static List<string> ParseSerialInput(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return new List<string>();
        return Separator.Split(raw)
            .Select(NormalizeCode)
            .Where(s => !string.IsNullOrEmpty(s))
            .ToList();
    }

    public static List<SerialCaptureDto> BuildSerialDtos(IEnumerable<string>? rawSerials)
    {
        var list = new List<SerialCaptureDto>();
        if (rawSerials == null) return list;

        foreach (var raw in rawSerials)
        {
            var code = NormalizeCode(raw);
            if (string.IsNullOrEmpty(code)) continue;
            if (DigitsOnly.IsMatch(code))
            {
                list.Add(new SerialCaptureDto { Imei = code });
            }
            else
            {
                list.Add(new SerialCaptureDto { SerialNumber = code });
            }
        }
        return list;
    }

    public static List<string> ValidateCartSerials(IEnumerable<CartItem> items)
    {
        var errors = new List<string>();
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        foreach (var item in items)
        {
            if (item.Product == null) continue;
            var cleaned = item.SerialNumbers.Select(NormalizeCode).Where(s => !string.IsNullOrEmpty(s)).ToList();

            if (item.Product.RequiresSerial && cleaned.Count != item.Quantity)
            {
                errors.Add($"{item.Product.Name}: {item.Quantity}টি সিরিয়াল/IMEI প্রয়োজন (দেওয়া হয়েছে {cleaned.Count}টি)");
            }

            foreach (var code in cleaned)
            {
                if (!seen.Add(code))
                {
                    errors.Add($"ডুপ্লিকেট সিরিয়াল/IMEI: {code}");
                }
            }
        }
        return errors;
    }
}
