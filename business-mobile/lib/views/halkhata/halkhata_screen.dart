import 'package:flutter/material.dart';
import '../../theme/app_colors.dart';

class HalkhataScreen extends StatefulWidget {
  const HalkhataScreen({super.key});

  @override
  State<HalkhataScreen> createState() => _HalkhataScreenState();
}

class _HalkhataScreenState extends State<HalkhataScreen> {
  final List<Map<String, dynamic>> _customers = [
    {
      'name': 'হাজী আব্দুস সামাদ',
      'phone': '01711-234567',
      'due': 8500.0,
      'lastPayment': '১৫ দিন আগে',
    },
    {
      'name': 'কামাল হোসেন (টিচার)',
      'phone': '01819-876543',
      'due': 3200.0,
      'lastPayment': '৩ দিন আগে',
    },
    {
      'name': 'মোস্তফা বেপারী',
      'phone': '01912-345678',
      'due': 12400.0,
      'lastPayment': '১ মাস আগে',
    },
    {
      'name': 'জাফর আহমেদ',
      'phone': '01678-901234',
      'due': 1850.0,
      'lastPayment': 'গতকাল',
    },
  ];

  void _showCollectPaymentDialog(Map<String, dynamic> customer) {
    final amountController = TextEditingController(text: customer['due'].toStringAsFixed(0));

    showDialog(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('${customer['name']} - টাকা আদায়'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('বর্তমান বকেয়া: ৳ ${customer['due'].toStringAsFixed(0)}'),
            const SizedBox(height: 12),
            TextField(
              controller: amountController,
              keyboardType: TextInputType.number,
              decoration: const InputDecoration(
                labelText: 'প্রাপ্ত টাকার পরিমাণ',
                prefixText: '৳ ',
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('বাতিল'),
          ),
          ElevatedButton(
            style: ElevatedButton.styleFrom(backgroundColor: AppColors.success),
            onPressed: () {
              Navigator.pop(ctx);
              ScaffoldMessenger.of(context).showSnackBar(
                SnackBar(
                  content: Text('৳ ${amountController.text} টাকা জমা করা হয়েছে এবং গ্রাহককে SMS পাঠানো হয়েছে!'),
                  backgroundColor: AppColors.success,
                ),
              );
            },
            child: const Text('জমা নিশ্চিত করুন'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final totalDue = _customers.fold(0.0, (sum, c) => sum + (c['due'] as double));

    return Scaffold(
      backgroundColor: AppColors.scaffoldBackground,
      appBar: AppBar(
        title: const Text('হালখাতা ও দেনাদার খাতা'),
        actions: [
          IconButton(
            icon: const Icon(Icons.person_add_alt_1_outlined),
            tooltip: 'নতুন গ্রাহক যোগ করুন',
            onPressed: () {},
          ),
        ],
      ),
      body: Column(
        children: [
          // Total Due Banner
          Container(
            padding: const EdgeInsets.all(16),
            color: Colors.white,
            child: Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                color: AppColors.warning.withOpacity(0.08),
                borderRadius: BorderRadius.circular(12),
                border: Border.all(color: AppColors.warning.withOpacity(0.3)),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'মোট বকেয়া পাওনা (Total Due)',
                        style: TextStyle(fontSize: 13, color: AppColors.textSecondary),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        '৳ ${totalDue.toStringAsFixed(0)}',
                        style: const TextStyle(
                          fontSize: 24,
                          fontWeight: FontWeight.bold,
                          color: AppColors.warning,
                        ),
                      ),
                    ],
                  ),
                  ElevatedButton.icon(
                    icon: const Icon(Icons.sms_outlined, size: 16),
                    label: const Text('সকলকে SMS রিমাইন্ডার'),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: AppColors.primary,
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                      textStyle: const TextStyle(fontSize: 12),
                    ),
                    onPressed: () {
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(
                          content: Text('সকল গ্রাহককে হালখাতা বকেয়া তাগাদা SMS পাঠানো হয়েছে!'),
                          backgroundColor: AppColors.info,
                        ),
                      );
                    },
                  ),
                ],
              ),
            ),
          ),

          // Customer List
          Expanded(
            child: ListView.separated(
              padding: const EdgeInsets.all(16),
              itemCount: _customers.length,
              separatorBuilder: (context, index) => const SizedBox(height: 10),
              itemBuilder: (ctx, idx) {
                final customer = _customers[idx];
                return Card(
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Row(
                      children: [
                        CircleAvatar(
                          backgroundColor: AppColors.primary.withOpacity(0.12),
                          child: Text(
                            customer['name'][0],
                            style: const TextStyle(
                              color: AppColors.primary,
                              fontWeight: FontWeight.bold,
                            ),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                customer['name'],
                                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 15),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                '${customer['phone']} • শেষ: ${customer['lastPayment']}',
                                style: const TextStyle(fontSize: 12, color: AppColors.textSecondary),
                              ),
                            ],
                          ),
                        ),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Text(
                              '৳ ${customer['due'].toStringAsFixed(0)}',
                              style: const TextStyle(
                                fontSize: 16,
                                fontWeight: FontWeight.bold,
                                color: AppColors.error,
                              ),
                            ),
                            const SizedBox(height: 4),
                            SizedBox(
                              height: 28,
                              child: OutlinedButton(
                                style: OutlinedButton.styleFrom(
                                  padding: const EdgeInsets.symmetric(horizontal: 10),
                                  side: const BorderSide(color: AppColors.success),
                                  foregroundColor: AppColors.success,
                                ),
                                onPressed: () => _showCollectPaymentDialog(customer),
                                child: const Text('আদায় (Collect)', style: TextStyle(fontSize: 11, fontWeight: FontWeight.bold)),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}
