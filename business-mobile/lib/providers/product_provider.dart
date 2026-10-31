import 'dart:convert';
import 'package:flutter/material.dart';
import '../config/api_config.dart';
import '../models/product_model.dart';
import '../services/api_service.dart';

class ProductProvider extends ChangeNotifier {
  List<ProductModel> _products = [];
  List<ProductModel> _filteredProducts = [];
  bool _isLoading = false;
  String _selectedCategory = 'সব';
  String _searchQuery = '';

  List<ProductModel> get products => _filteredProducts;
  bool get isLoading => _isLoading;
  String get selectedCategory => _selectedCategory;

  ProductProvider() {
    _loadSampleProducts();
  }

  void _loadSampleProducts() {
    _products = [
      ProductModel(
        id: '1',
        name: 'Miniket Rice (মিনিকেট চাল)',
        nameBn: 'মিনিকেট চাল ২৫ কেজি',
        barcode: '8941100123456',
        price: 1850.0,
        costPrice: 1680.0,
        stockQuantity: 45.0,
        categoryName: 'মুদি (Grocery)',
        unit: 'বস্তা',
      ),
      ProductModel(
        id: '2',
        name: 'Soybean Oil 5L (সয়াবিন তেল)',
        nameBn: 'তীর সয়াবিন তেল ৫ লিটার',
        barcode: '8941100234567',
        price: 820.0,
        costPrice: 770.0,
        stockQuantity: 30.0,
        categoryName: 'মুদি (Grocery)',
        unit: 'বোতল',
      ),
      ProductModel(
        id: '3',
        name: 'Aci Pure Salt 1kg (লবণ)',
        nameBn: 'এসিআই পিওর লবণ ১ কেজি',
        barcode: '8941100345678',
        price: 42.0,
        costPrice: 35.0,
        stockQuantity: 120.0,
        categoryName: 'মুদি (Grocery)',
        unit: 'প্যাকেট',
      ),
      ProductModel(
        id: '4',
        name: 'Napa Extra 500mg (প্যারাসিটামল)',
        nameBn: 'নাপা এক্সট্রা ট্যাবলেট',
        barcode: '8941100456789',
        price: 30.0,
        costPrice: 24.0,
        stockQuantity: 500.0,
        categoryName: 'ফার্মেসি (Pharmacy)',
        unit: 'পাতা',
      ),
      ProductModel(
        id: '5',
        name: 'Dettol Soap 125g (সাবান)',
        nameBn: 'ডেটোল সাবান ১২৫ গ্রাম',
        barcode: '8941100567890',
        price: 75.0,
        costPrice: 65.0,
        stockQuantity: 60.0,
        categoryName: 'কসমেটিকস (Cosmetics)',
        unit: 'টি',
      ),
      ProductModel(
        id: '6',
        name: 'Taaza Tea Bag 50pcs (চা)',
        nameBn: 'তাজা টি ব্যাগ ৫০ পিস',
        barcode: '8941100678901',
        price: 160.0,
        costPrice: 140.0,
        stockQuantity: 25.0,
        categoryName: 'মুদি (Grocery)',
        unit: 'বক্স',
      ),
    ];
    _applyFilter();
  }

  Future<void> fetchProducts() async {
    _isLoading = true;
    notifyListeners();

    try {
      final response = await ApiService.get(ApiConfig.products);
      if (response.statusCode >= 200 && response.statusCode < 300) {
        final data = jsonDecode(response.body);
        final list = data['data'] ?? data['products'] ?? [];
        if (list is List && list.isNotEmpty) {
          _products = list.map((item) => ProductModel.fromJson(item)).toList();
        }
      }
    } catch (_) {
      // Keep sample products if API offline
    } finally {
      _isLoading = false;
      _applyFilter();
      notifyListeners();
    }
  }

  void search(String query) {
    _searchQuery = query.toLowerCase();
    _applyFilter();
    notifyListeners();
  }

  void filterByCategory(String category) {
    _selectedCategory = category;
    _applyFilter();
    notifyListeners();
  }

  void _applyFilter() {
    _filteredProducts = _products.where((p) {
      final matchesCategory = _selectedCategory == 'সব' || p.categoryName == _selectedCategory;
      final matchesQuery = _searchQuery.isEmpty ||
          p.name.toLowerCase().contains(_searchQuery) ||
          (p.nameBn != null && p.nameBn!.contains(_searchQuery)) ||
          (p.barcode != null && p.barcode!.contains(_searchQuery));
      return matchesCategory && matchesQuery;
    }).toList();
  }

  ProductModel? findByBarcode(String barcode) {
    try {
      return _products.firstWhere((p) => p.barcode == barcode);
    } catch (_) {
      return null;
    }
  }
}
