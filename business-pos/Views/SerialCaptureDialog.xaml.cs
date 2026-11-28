using System.Windows;
using System.Windows.Controls;
using GrameenPOS.Models;
using GrameenPOS.Services;

namespace GrameenPOS.Views;

public partial class SerialCaptureDialog : Window
{
    private readonly List<(CartItem Item, TextBox InputBox)> _inputs = new();

    public string? CustomerPhone => string.IsNullOrWhiteSpace(CustomerPhoneBox.Text)
        ? null
        : CustomerPhoneBox.Text.Trim();

    public SerialCaptureDialog(IEnumerable<CartItem> itemsRequiringSerials, string? existingPhone = null)
    {
        InitializeComponent();
        CustomerPhoneBox.Text = existingPhone ?? string.Empty;

        foreach (var item in itemsRequiringSerials)
        {
            var label = new TextBlock
            {
                Text = $"{item.Product.Name} ({item.Quantity}টি — প্রতি লাইনে বা কমা দিয়ে আলাদা করুন):",
                FontWeight = FontWeights.Medium,
                Margin = new Thickness(0, 6, 0, 4)
            };
            var box = new TextBox
            {
                AcceptsReturn = true,
                Height = Math.Max(48, Math.Min(110, item.Quantity * 24 + 24)),
                TextWrapping = TextWrapping.Wrap,
                VerticalScrollBarVisibility = ScrollBarVisibility.Auto,
                Text = string.Join(Environment.NewLine, item.SerialNumbers),
                Padding = new Thickness(6),
                FontSize = 13
            };
            ItemsPanel.Children.Add(label);
            ItemsPanel.Children.Add(box);
            _inputs.Add((item, box));
        }
    }

    private void Confirm_Click(object sender, RoutedEventArgs e)
    {
        foreach (var (item, box) in _inputs)
        {
            item.SerialNumbers = SerialCaptureHelper.ParseSerialInput(box.Text);
        }

        var errors = SerialCaptureHelper.ValidateCartSerials(_inputs.Select(x => x.Item));
        if (errors.Count > 0)
        {
            ErrorText.Text = string.Join(Environment.NewLine, errors);
            return;
        }

        DialogResult = true;
        Close();
    }

    private void Cancel_Click(object sender, RoutedEventArgs e)
    {
        DialogResult = false;
        Close();
    }
}
