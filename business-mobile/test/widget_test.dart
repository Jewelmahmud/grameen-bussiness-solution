import 'package:flutter_test/flutter_test.dart';
import 'package:grameen_business_mobile/main.dart';

void main() {
  testWidgets('App loads smoke test', (WidgetTester tester) async {
    await tester.pumpWidget(const GrameenBusinessApp());
    expect(find.byType(GrameenBusinessApp), findsOneWidget);
  });
}
