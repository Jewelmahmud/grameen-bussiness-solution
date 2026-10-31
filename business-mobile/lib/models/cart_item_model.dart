import 'product_model.dart';

class CartItemModel {
  final ProductModel product;
  double quantity;
  double discount;

  CartItemModel({
    required this.product,
    this.quantity = 1.0,
    this.discount = 0.0,
  });

  double get subtotal => (product.price * quantity) - discount;

  Map<String, dynamic> toJson() {
    return {
      'product_id': product.id,
      'product_name': product.name,
      'price': product.price,
      'quantity': quantity,
      'discount': discount,
      'subtotal': subtotal,
    };
  }
}
