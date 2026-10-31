class UserModel {
  final String id;
  final String name;
  final String email;
  final String? role;
  final String? tenantUuid;
  final String? businessTypeUuid;

  UserModel({
    required this.id,
    required this.name,
    required this.email,
    this.role,
    this.tenantUuid,
    this.businessTypeUuid,
  });

  factory UserModel.fromJson(Map<String, dynamic> json) {
    return UserModel(
      id: json['id']?.toString() ?? json['user_uuid']?.toString() ?? '',
      name: json['name'] ?? json['full_name'] ?? 'User',
      email: json['email'] ?? '',
      role: json['role'] ?? json['role_name'] ?? 'admin',
      tenantUuid: json['tenant_uuid'] ?? json['tenantUuid'],
      businessTypeUuid: json['business_type_uuid'] ?? json['businessTypeUuid'],
    );
  }

  Map<String, dynamic> toJson() {
    return {
      'id': id,
      'name': name,
      'email': email,
      'role': role,
      'tenant_uuid': tenantUuid,
      'business_type_uuid': businessTypeUuid,
    };
  }
}
