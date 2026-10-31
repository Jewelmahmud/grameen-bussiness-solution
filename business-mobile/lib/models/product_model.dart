class ProductModel {
  final String id;
  final String name;
  final String? nameBn;
  final String? barcode;
  final String? sku;
  final double price;
  final double costPrice;
  final double stockQuantity;
  final String? categoryName;
  final String? imageUrl;
  final String? unit;

  ProductModel({
    required this.id,
    required this.name,
    this.nameBn,
    this.barcode,
    this.sku,
    required this.price,
    this.costPrice = 0.0,
    this.stockQuantity = 0.0,
    this.categoryName,
    this.imageUrl,
    this.unit = 'টি',
  });

  factory ProductModel.fromJson(Map<String, dynamic> json) {
    return ProductModel(
      id: json['id']?.toString() ?? json['product_uuid']?.toString() ?? '',
      name: json['name'] ?? '',
      nameBn: json['name_bn'] ?? json['name'],
      barcode: json['barcode'],
      sku: json['sku'],
      price: (json['price'] ?? json['selling_price'] ?? 0.0).toDouble(),
      costPrice: (json['cost_price'] ?? json['purchase_price'] ?? 0.0).toDouble(),
      stockQuantity: (json['stock_quantity'] ?? json['quantity'] ?? 0.0).toDouble(),
      categoryName: json['category_name'] ?? json['category']?['name'],
      imageUrl: json['image_url'] ?? json['image'],
      unit: json['unit'] ?? 'টি',
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'name': name,
      'name_bn': nameBn,
      'barcode': barcode,
      'sku': sku,
      'price': price,
      'cost_price': costPrice,
      'stock_quantity': stockQuantity,
      'category_name': categoryName,
      'image_url': imageUrl,
      'unit': unit,
    };
  }
}
