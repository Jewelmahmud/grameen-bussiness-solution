import 'package:flutter/material.dart';
import '../models/cart_item_model.dart';
import '../models/product_model.dart';

enum PaymentMethod { cash, bkash, nagad, card, halkhata }

class PosProvider extends ChangeNotifier {
  final List<CartItemModel> _cartItems = [];
  double _discount = 0.0;
  final double _taxRate = 0.05; // 5% default VAT
  PaymentMethod _paymentMethod = PaymentMethod.cash;
  String _customerName = '';
  String _customerPhone = '';

  List<CartItemModel> get cartItems => List.unmodifiable(_cartItems);
  double get discount => _discount;
  double get taxRate => _taxRate;
  PaymentMethod get paymentMethod => _paymentMethod;
  String get customerName => _customerName;
  String get customerPhone => _customerPhone;

  int get totalItemCount => _cartItems.fold(0, (sum, item) => sum + item.quantity.toInt());

  double get subtotal => _cartItems.fold(0.0, (sum, item) => sum + item.subtotal);

  double get taxAmount => (subtotal - _discount) * _taxRate;

  double get grandTotal {
    final total = (subtotal - _discount) + taxAmount;
    return total > 0 ? total : 0.0;
  }

  void addToCart(ProductModel product) {
    final existingIndex = _cartItems.indexWhere((item) => item.product.id == product.id);
    if (existingIndex >= 0) {
      _cartItems[existingIndex].quantity += 1;
    } else {
      _cartItems.add(CartItemModel(product: product));
    }
    notifyListeners();
  }

  void updateQuantity(String productId, double quantity) {
    final index = _cartItems.indexWhere((item) => item.product.id == productId);
    if (index >= 0) {
      if (quantity <= 0) {
        _cartItems.removeAt(index);
      } else {
        _cartItems[index].quantity = quantity;
      }
      notifyListeners();
    }
  }

  void removeFromCart(String productId) {
    _cartItems.removeWhere((item) => item.product.id == productId);
    notifyListeners();
  }

  void setDiscount(double discount) {
    _discount = discount;
    notifyListeners();
  }

  void setPaymentMethod(PaymentMethod method) {
    _paymentMethod = method;
    notifyListeners();
  }

  void setCustomerInfo({required String name, required String phone}) {
    _customerName = name;
    _customerPhone = phone;
    notifyListeners();
  }

  void clearCart() {
    _cartItems.clear();
    _discount = 0.0;
    _customerName = '';
    _customerPhone = '';
    _paymentMethod = PaymentMethod.cash;
    notifyListeners();
  }
}
