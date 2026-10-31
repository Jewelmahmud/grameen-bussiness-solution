import 'package:flutter/material.dart';

/// AppColors matching the exact palette from business-frontend
class AppColors {
  // Brand Gradients (#667eea -> #764ba2)
  static const Color primaryStart = Color(0xFF667EEA);
  static const Color primaryEnd = Color(0xFF764BA2);

  static const LinearGradient primaryGradient = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [primaryStart, primaryEnd],
  );

  static const LinearGradient accentGradient = LinearGradient(
    begin: Alignment.topLeft,
    end: Alignment.bottomRight,
    colors: [Color(0xFF5E35B1), Color(0xFF1E88E5)],
  );

  // Solid Brand Colors
  static const Color primary = Color(0xFF667EEA);
  static const Color primaryDark = Color(0xFF764BA2);
  static const Color secondary = Color(0xFF764BA2);

  // Status & Feedback Colors
  static const Color success = Color(0xFF2E7D32);
  static const Color warning = Color(0xFFED6C02);
  static const Color error = Color(0xFFD32F2F);
  static const Color info = Color(0xFF0288D1);

  // Background & Surface
  static const Color scaffoldBackground = Color(0xFFF8F9FA);
  static const Color cardBackground = Colors.white;
  static const Color inputBackground = Color(0xFFF8F9FA);
  static const Color inputHover = Color(0xFFF0F2F5);

  // Neutral / Text
  static const Color textPrimary = Color(0xFF1F2937);
  static const Color textSecondary = Color(0xFF6B7280);
  static const Color textMuted = Color(0xFF9CA3AF);
  static const Color border = Color(0xFFE5E7EB);
  static const Color divider = Color(0xFFEEEEEE);

  // Mobile Banking Branding (Bangladesh)
  static const Color bkash = Color(0xFFE2136E);
  static const Color nagad = Color(0xFFF7941D);
  static const Color rocket = Color(0xFF8C3494);
}
