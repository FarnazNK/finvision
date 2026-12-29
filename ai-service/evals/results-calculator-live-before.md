Live run on December 29, 2026, before the fix (production at fe67c35, one run per case).

Calculator agent: 4/6 passed, 22 agent steps.

| Case | Result | Steps | Answer or reason |
| --- | --- | --- | --- |
| osaka_cad (found live) | **fail** | 6 | no accepted answer |
| northwind_late (found live) | **fail** | 2 | missing one of already/either way/regardless/even without/as it stands/anyway/does not cause/doesn't cause/not caused/not the cause/does not change/doesn't change/same: If Northwind pays 14 days late, the company will still be short when it pays payroll. The shortfall occurs at that point in the forecast. |
| why_short | pass | 3 | The company runs out of money when it pays Payroll on January 14. The payroll payment comes after the earlier customer payments from Maple Ridge and Hengda, and it pushes the balance below the require |
| hengda_later | pass | 5 | Yes, you can pay Hengda up to 14 days after the due date. The amendment allows a 14‑day delay with a 2.5% fee. |
| maple_early | pass | 5 | No, Maple Ridge cannot pay early. The company’s own email states they can’t pay before the due date. |
| general | pass | 1 | A line of credit is a flexible loan that lets you borrow up to a set limit whenever you need it, and you only pay interest on what you actually use. |
