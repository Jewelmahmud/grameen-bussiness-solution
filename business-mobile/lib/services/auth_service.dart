import 'dart:convert';
import 'package:shared_preferences/shared_preferences.dart';
import '../config/api_config.dart';
import '../models/user_model.dart';
import 'api_service.dart';

class AuthService {
  static Future<Map<String, dynamic>> login(String email, String password) async {
    try {
      final response = await ApiService.post(ApiConfig.login, {
        'email': email,
        'password': password,
      });

      final data = jsonDecode(response.body);

      if (response.statusCode >= 200 && response.statusCode < 300 && data['success'] == true) {
        final prefs = await SharedPreferences.getInstance();

        if (data['tokens'] != null) {
          await prefs.setString('accessToken', data['tokens']['accessToken'] ?? '');
          await prefs.setString('refreshToken', data['tokens']['refreshToken'] ?? '');
        }

        if (data['user'] != null) {
          await prefs.setString('user', jsonEncode(data['user']));
        }

        if (data['tenant_uuid'] != null) {
          await prefs.setString('tenant_uuid', data['tenant_uuid']);
        }

        final user = UserModel.fromJson(data['user'] ?? {});
        return {'success': true, 'user': user};
      } else {
        return {
          'success': false,
          'message': data['message'] ?? 'লগইন ব্যর্থ হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।'
        };
      }
    } catch (e) {
      return {
        'success': false,
        'message': 'সার্ভারে সংযোগ করা সম্ভব হয়নি: $e'
      };
    }
  }

  static Future<void> logout() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove('accessToken');
    await prefs.remove('refreshToken');
    await prefs.remove('user');
    await prefs.remove('tenant_uuid');
  }

  static Future<UserModel?> getCurrentUser() async {
    final prefs = await SharedPreferences.getInstance();
    final userStr = prefs.getString('user');
    if (userStr != null) {
      try {
        final map = jsonDecode(userStr);
        return UserModel.fromJson(map);
      } catch (_) {}
    }
    return null;
  }
}
