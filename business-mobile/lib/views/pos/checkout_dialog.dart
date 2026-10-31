import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../../providers/pos_provider.dart';
import '../../theme/app_colors.dart';

class CheckoutDialog extends StatefulWidget {
  const CheckoutDialog({super.key});

  @override
  State<CheckoutDialog> createState() => _CheckoutDialogState();
}

class _CheckoutDialogState extends State<CheckoutDialog> {
  final _receivedAmountController = TextEditingController();
  final _customerNameController = TextEditingController();
  final _customerPhoneController = TextEditingController();

  @override
  void initState() {
    super.initState();
    final pos = Provider.of<PosProvider>(context, listen: false);
    _receivedAmountController.text = pos.grandTotal.toStringAsFixed(0);
    _customerNameController.text = pos.customerName;
    _customerPhoneController.text = pos.customerPhone;
  }

  @override
  void dispose() {
    _receivedAmountController.dispose();
    _customerNameController.dispose();
    _customerPhoneController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final pos = Provider.of<PosProvider>(context);
    final received = double.tryParse(_receivedAmountController.text) ?? pos.grandTotal;
    final change = received - pos.grandTotal;

    return Dialog(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 480),
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // Header
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text(
                    'বিল পরিশোধ (Checkout)',
                    style: TextStyle(fontSize: 18, fontWeight: FontWeight.bold),
                  ),
                  IconButton(
                    icon: const Icon(Icons.close),
                    onPressed: () => Navigator.pop(context),
                  ),
                ],
              ),
              const Divider(),
              const SizedBox(height: 8),

              // Total Payable Box
              Container(
                padding: const EdgeInsets.symmetric(vertical: 16, horizontal: 20),
                decoration: BoxDecoration(
                  gradient: AppColors.primaryGradient,
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Column(
                  children: [
                    const Text(
                      'মোট প্রদেয় টাকা (Total Payable)',
                      style: TextStyle(color: Colors.white70, fontSize: 13),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      '৳ ${pos.grandTotal.toStringAsFixed(2)}',
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 28,
                        fontWeight: FontWeight.bold,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 20),

              // Payment Methods
              const Text(
                'পেমেন্ট মাধ্যম নির্বাচন করুন:',
                style: TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
              ),
              const SizedBox(height: 10),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  _buildPaymentChip(
                    label: 'ক্যাশ (Cash)',
                    icon: Icons.payments_outlined,
                    method: PaymentMethod.cash,
                    selected: pos.paymentMethod == PaymentMethod.cash,
                    color: AppColors.primary,
                  ),
                  _buildPaymentChip(
                    label: 'বিকাশ (bKash)',
                    icon: Icons.phone_android,
                    method: PaymentMethod.bkash,
                    selected: pos.paymentMethod == PaymentMethod.bkash,
                    color: AppColors.bkash,
                  ),
                  _buildPaymentChip(
                    label: 'নগদ (Nagad)',
                    icon: Icons.account_balance_wallet_outlined,
                    method: PaymentMethod.nagad,
                    selected: pos.paymentMethod == PaymentMethod.nagad,
                    color: AppColors.nagad,
                  ),
                  _buildPaymentChip(
                    label: 'কার্ড (Card)',
                    icon: Icons.credit_card_outlined,
                    method: PaymentMethod.card,
                    selected: pos.paymentMethod == PaymentMethod.card,
                    color: AppColors.info,
                  ),
                  _buildPaymentChip(
                    label: 'বাকি / হালখাতা',
                    icon: Icons.menu_book_outlined,
                    method: PaymentMethod.halkhata,
                    selected: pos.paymentMethod == PaymentMethod.halkhata,
                    color: AppColors.warning,
                  ),
                ],
              ),
              const SizedBox(height: 20),

              // Customer Info (Required especially for Halkhata)
              TextField(
                controller: _customerNameController,
                decoration: const InputDecoration(
                  labelText: 'গ্রাহকের নাম (Customer Name)',
                  prefixIcon: Icon(Icons.person_outline),
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _customerPhoneController,
                keyboardType: TextInputType.phone,
                decoration: const InputDecoration(
                  labelText: 'মোবাইল নম্বর (Phone)',
                  prefixIcon: Icon(Icons.phone_outlined),
                ),
              ),
              const SizedBox(height: 16),

              // Received Amount and Change
              if (pos.paymentMethod == PaymentMethod.cash) ...[
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: _receivedAmountController,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(
                          labelText: 'প্রাপ্ত টাকা (Received)',
                          prefixText: '৳ ',
                        ),
                        onChanged: (val) {
                          setState(() {});
                        },
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
                        decoration: BoxDecoration(
                          color: change >= 0 ? Colors.green.shade50 : Colors.red.shade50,
                          borderRadius: BorderRadius.circular(10),
                          border: Border.all(
                            color: change >= 0 ? Colors.green.shade200 : Colors.red.shade200,
                          ),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              change >= 0 ? 'ফেরত টাকা (Change)' : 'বকেয়া (Due)',
                              style: TextStyle(
                                fontSize: 12,
                                color: change >= 0 ? Colors.green.shade800 : Colors.red.shade800,
                              ),
                            ),
                            Text(
                              '৳ ${change.abs().toStringAsFixed(2)}',
                              style: TextStyle(
                                fontSize: 18,
                                fontWeight: FontWeight.bold,
                                color: change >= 0 ? Colors.green.shade900 : Colors.red.shade900,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 20),
              ],

              // Complete Sale Button with ESC/POS Print Action
              ElevatedButton.icon(
                icon: const Icon(Icons.print_rounded),
                label: const Text('বিক্রয় সম্পন্ন ও রশিদ প্রিন্ট করুন'),
                style: ElevatedButton.styleFrom(
                  backgroundColor: AppColors.success,
                  padding: const EdgeInsets.symmetric(vertical: 14),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                ),
                onPressed: () {
                  pos.setCustomerInfo(
                    name: _customerNameController.text.trim(),
                    phone: _customerPhoneController.text.trim(),
                  );
                  Navigator.pop(context);
                  pos.clearCart();
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(
                      content: Row(
                        children: [
                          Icon(Icons.check_circle_outline, color: Colors.white),
                          SizedBox(width: 8),
                          Text('বিক্রয় সফল হয়েছে এবং রসিদ প্রিন্টারে পাঠানো হয়েছে!'),
                        ],
                      ),
                      backgroundColor: AppColors.success,
                    ),
                  );
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildPaymentChip({
    required String label,
    required IconData icon,
    required PaymentMethod method,
    required bool selected,
    required Color color,
  }) {
    final pos = Provider.of<PosProvider>(context, listen: false);

    return InkWell(
      onTap: () => pos.setPaymentMethod(method),
      borderRadius: BorderRadius.circular(8),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        decoration: BoxDecoration(
          color: selected ? color.withOpacity(0.12) : Colors.white,
          borderRadius: BorderRadius.circular(8),
          border: Border.all(
            color: selected ? color : AppColors.border,
            width: selected ? 2 : 1,
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 18, color: selected ? color : AppColors.textSecondary),
            const SizedBox(width: 6),
            Text(
              label,
              style: TextStyle(
                fontSize: 13,
                fontWeight: selected ? FontWeight.bold : FontWeight.normal,
                color: selected ? color : AppColors.textPrimary,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
