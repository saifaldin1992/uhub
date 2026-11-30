# 4. قاموس البيانات

الأنواع بصيغة PostgreSQL. `PK` مفتاح أساسي، `FK` مفتاح أجنبي، `U` فريد، `NN` غير فارغ.

## governorates — المحافظات (مرجعي، المالك)
| الحقل | النوع | القيود | الوصف |
|---|---|---|---|
| code | char(2) | PK, `^[0-9]{2}$` | الرمز الرسمي (⚠ Q1) |
| name_ar / name_en | text | NN | الاسم |
| source | text | NN | مرجع الجدول الرسمي ورقم الوثيقة |
| active | boolean | NN | لا يُحذف رمز مستخدم |

## institution_types — أنواع المؤسسات (مرجعي)
| code | smallint | PK, 1–9 | 1 حكومية، 2 تقنية، 3 أهلية، 4 كلية مستقلة، 5 معهد مستقل، 6–9 محجوزة |
| name_ar / name_en | text | NN | |
| allowed | boolean | NN | المحجوزة غير مسموحة حتى تُفعَّل |

## institutions — المؤسسات
| id | uuid | PK | المفتاح الداخلي (الرمز الحالي ذو 3 خانات يبقى للتوافق) |
| number | char(7) | U, غير قابل للتعديل | `type(1)+gov(2)+seq(4)` |
| type_code | smallint | FK institution_types | |
| gov_code | char(2) | FK governorates | |
| seq | smallint | 1–9999, U(type, gov, seq) | |
| name_ar / name_en | text | NN | الاسم قابل للتغيير دون تغيير الرقم |
| ownership | text | public/private | |
| slug | text | U | اسم الرابط |
| status | text | active/suspended/closed | لا حذف |
| number_issued_at / number_issued_by | timestamptz / uuid | NN بعد الإصدار | |

## org_units — الوحدات
| id | uuid | PK | |
| institution_id | uuid | FK, NN | |
| parent_id | uuid | FK org_units | الهيكل الشجري |
| kind | text | college/institute/center/department/admin_unit/presidency | |
| code | text | U(institution, code) | رمز داخلي للعرض والتقارير (لا يدخل في أي رقم) |
| name_ar / name_en | text | NN | |
| valid_from / valid_to | date | | تاريخ السريان |

## persons — الأشخاص
| id | uuid | PK | المعرّف الداخلي الثابت |
| display_code | text | U | `P-000123` للاستخدام الإداري الداخلي فقط |
| institution_id | uuid | FK, NN | المؤسسة التي أنشأت الملف |
| full_name_ar / full_name_en | text | NN / — | الاسم الرباعي واللقب |
| mother_name | text | | يساعد على كشف التكرار |
| birth_date | date | | |
| gender | text | m/f | |
| national_id | text | مشفّر، U داخل المؤسسة | اختياري؛ لا يُعتمد عليه وحده |
| phone / email | text | | |
| status | text | active/deceased/merged | الدمج عند اكتشاف تكرار، دون حذف |

## record_categories — فئات السجل (مرجعي)
| code | smallint | PK 1–9 | 1 طالب، 2 هيئة تدريسية، 3 موظف إداري، 4 محاضر خارجي/متعاقد (D7)، 5–9 احتياط |
| name_ar / name_en | text | NN | |
| allowed | boolean | NN | |

## record_counters — عدّادات التسلسل
| institution_id | uuid | PK جزء | |
| issue_year | smallint | PK جزء | |
| category | smallint | PK جزء | |
| last_seq | int | 0–99999 | يُقفل ويُزاد ذرياً |
| warned_70 / warned_90 | timestamptz | | وقت إرسال التنبيه |

## person_records — أرقام السجلات الصادرة
| id | uuid | PK | المفتاح الداخلي للعلاقات |
| person_id | uuid | FK persons, NN | |
| institution_id | uuid | FK, NN | |
| issue_year | smallint | NN | سنة الإصدار (D4) |
| category | smallint | FK record_categories | |
| seq | int | 1–99999 | |
| record_number | char(11) | NN | `year(4)+cat(1)+seq(5)+check(1)` |
| full_number | char(18) | U | رقم المؤسسة + رقم السجل؛ Damm صحيح |
| status | text | active/suspended/ended/cancelled | الوثيقة 6 |
| issue_reason | text | FK قائمة الأسباب | الوثيقة 6 |
| previous_record_id | uuid | FK person_records | العودة بقبول جديد، تغير الصفة |
| admission_id | uuid | FK admissions | للطلاب |
| started_on / ended_on | date | | |
| end_reason | text | FK قائمة الأسباب | |
| decision_id | uuid | FK decisions | سند الإصدار أو الإنهاء |
| issued_by / issued_at | uuid / timestamptz | NN | |
| cancelled_by / cancelled_at / cancel_reason | | | الإلغاء لا يحرر الرقم |

## academic_enrollments — الانتساب الأكاديمي
| id | uuid | PK | |
| record_id | uuid | FK person_records (فئة 1) | |
| unit_id / department_id | uuid | FK org_units | |
| program_id | uuid | FK programs | |
| degree | text | technical_diploma/bachelor/higher_diploma/master/phd | |
| shift | text | morning/evening | |
| stage | smallint | 1–7 | المرحلة |
| academic_year | text | مثل 2026-2027 | |
| valid_from / valid_to | date | فريد جزئي على الحالي | التاريخ يبقى |
| decision_id | uuid | FK decisions | |

## employment_assignments — الانتساب الوظيفي
| id | uuid | PK | |
| record_id | uuid | FK person_records (فئة 2/3/4) | |
| unit_id | uuid | FK org_units | |
| job_title | text | NN | المسمى الوظيفي |
| academic_rank | text | | اللقب العلمي (مدرس مساعد… أستاذ) |
| position | text | | منصب إداري (عميد، رئيس قسم…) — D6 |
| contract_type | text | permanent/contract/external/... | |
| valid_from / valid_to | date | | |
| decision_id | uuid | FK decisions | |

## admissions — القبول
| id | uuid | PK | |
| institution_id | uuid | FK | |
| person_id | uuid | FK persons | |
| program_id | uuid | FK programs | |
| channel | text | central/parallel/evening/postgraduate/transfer_in/other | قناة القبول |
| academic_year | text | | |
| status | text | applied/accepted/rejected/withdrawn/enrolled | |
| decision_id | uuid | FK decisions | |
| record_id | uuid | FK person_records | يُملأ عند إصدار السجل |

## record_status_events — تاريخ الحالات
| id | bigint | PK | |
| record_id | uuid | FK, NN | |
| from_status / to_status | text | NN | |
| event | text | NN | الوثيقة 6 (رسوب، تأجيل، انسحاب، فصل، تخرج، نقل…) |
| reason | text | | |
| decision_id | uuid | FK | |
| effective_on | date | NN | |
| by / at | uuid / timestamptz | NN | |

## decisions — القرارات الإدارية
| id | uuid | PK | |
| institution_id | uuid | FK | |
| kind | text | admission/transfer/dismissal/appointment/cancellation/... | |
| number / date | text / date | | رقم الأمر الإداري وتاريخه |
| summary | text | | |
| attachment_path | text | | ملف مخزّن (لاحقاً) |

## audit_events — التدقيق (إلحاقي)
| id | bigint | PK | |
| institution_id | uuid | | |
| actor_id | uuid | | |
| at | timestamptz | NN | |
| action | text | NN | insert/update/cancel/issue/login... |
| table_name / row_id | text | | |
| before / after | jsonb | | |
| reason | text | | |

## numbering_settings
| key | text | PK | `warn_at = 0.7, 0.9`، `damm = on` ... |
| value | jsonb | | يعدّلها المالك فقط |
