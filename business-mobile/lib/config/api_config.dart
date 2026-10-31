import 'dart:io' show Platform;
import 'package:flutter/foundation.dart' show kIsWeb;

class ApiConfig {
  // Staging / Production Base URL
  static const String stagingBaseUrl = 'https://business.grameenbazaar.com/api/v1';

  // Local Development Base URL
  static String get localBaseUrl {
    if (kIsWeb) {
      return 'http://localhost:3040/api/v1';
    }
    try {
      if (Platform.isAndroid) {
        // 10.0.2.2 points to host machine from Android Emulator
        return 'http://10.0.2.2:3040/api/v1';
      }
    } catch (_) {}
    return 'http://localhost:3040/api/v1';
  }

  // Active Base URL
  static String baseUrl = localBaseUrl;

  // Company / Tenant Context
  static const String defaultCompanyId = 'db9a31a2-d723-42aa-9ae3-0940939ceba5';

  // Endpoints
  static String get login => '$baseUrl/auth/login';
  static String get me => '$baseUrl/auth/me';
  static String get products => '$baseUrl/catalog/products';
  static String get categories => '$baseUrl/catalog/categories';
  static String get sales => '$baseUrl/sales';
  static String get posCheckout => '$baseUrl/sales/pos';
  static String get dashboardStats => '$baseUrl/reports/dashboard';
  static String get halkhata => '$baseUrl/finance/halkhata';
}
