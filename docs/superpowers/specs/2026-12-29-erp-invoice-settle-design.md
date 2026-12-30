# Settle ด้วย invoice จาก ERP: design

สถานะ: approve แล้ว (2026-12-30) และทำใน POC แล้ว

ป้ายกำกับ: **[ยืนยัน]** เจ้าของงานตัดสินใจแล้ว / **[เสนอ]** ผู้ออกแบบเลือกให้ แก้ได้ตอน review / **[เปิด]** ยังไม่มีคำตอบ

## 1. ปัญหา

User เปิด PR 200,000 แต่จัดซื้อทำ PO ได้ 195,000 ส่วนต่าง 5,000 ยังไม่ควรถูกใช้จนกว่าจะจ่ายครบ และ PO เดียวอาจแบ่งจ่ายหลาย invoice **[ยืนยัน]**

ตอนนี้ settle ได้ครั้งเดียวและคืนส่วนที่เหลือทันที invoice งวดแรกจึงปิดทั้งรายการ

**เป้าหมาย**

- ตัดยอดจริงได้หลายครั้งต่อ 1 reservation และคืนส่วนที่เหลือเมื่อระบบต้นทางบอกว่าจบแล้ว
- ยอดจริงมาจาก ERP บัญชีไม่ต้องคีย์ยอดซ้ำ **[ยืนยัน]**
- แก้การจับคู่ผิดได้โดยไม่ลบประวัติ

**ไม่ทำในรอบนี้**

- ต่อ D365BC และ Peak จริง POC จำลอง invoice ที่ส่งเข้ามา
- ส่งข้อมูลจาก Budget Service ไป ERP
- จับคู่อัตโนมัติ
- Callback จริงไป Procurement app ให้ทำพร้อม API (กติกาอยู่ใน section 4)
- ยอด On hold และสถานะของ PO

## 2. แนวทาง

### เงินส่วนต่างอยู่ที่ไหน

| แนวทาง | ผล |
|---|---|
| ใช้ settle เดิม | รองรับหลาย invoice ไม่ได้ |
| **อยู่ใน Reserved จนกว่าจะจบ** | กันเงินได้โดยไม่ต้องเพิ่มยอดใหม่ |
| เพิ่มยอด On hold | แยกให้เห็นเงินที่ประหยัดได้ แต่เพิ่มยอดและขั้นตอนโดยไม่ได้กันเงินดีกว่าเดิม |

### ยอดจริงมาทางไหน

| แนวทาง | ผล |
|---|---|
| บัญชีคีย์ใน Budget Service | เริ่มง่าย แต่คีย์ 2 ที่ |
| Budget Service → ERP | เราไม่มี vendor, VAT และข้อมูลอื่นที่ ERP ต้องใช้ |
| **ERP → Budget Service [ยืนยัน]** | ยอดมาจาก book of record บัญชีแค่จับคู่ |

## 3. Flow

Consumer app ดูแล step ของตัวเอง แล้วเรียก Budget Service เฉพาะตอนที่เงินเปลี่ยน

| เหตุการณ์ | สิ่งที่ส่งมา | Reserved | Consumed | สถานะ |
|---|---|---:|---:|---|
| ส่ง PR | Reserve 200,000 | 200,000 | 0 | `HELD` |
| PR approved, สร้างและ approve PO 195,000 | - | 200,000 | 0 | `HELD` |
| Invoice งวดแรกเข้ามา | Invoice 100,000 จาก ERP | 200,000 | 0 | `HELD` |
| บัญชีจับคู่งวดแรก | - | 100,000 | 100,000 | `HELD` |
| Invoice งวดสุดท้ายเข้ามา และบัญชีจับคู่ | Invoice 95,000 จาก ERP | 5,000 | 195,000 | `HELD` |
| จัดซื้อปิด PO | Release | 0 | 195,000 | `SETTLED` คืน 5,000 |

PR ไม่ผ่านหรือถูกยกเลิกก่อนมี invoice ให้ release ทั้งก้อนเหมือนเดิม Procurement app ต้องไม่ลดยอดจองตอนออก PO ถ้ายังไม่อยากคืนส่วนต่าง

## 4. กติกา

### รับ invoice

- ERP ส่ง provider, company, external ID, เลข invoice, vendor, วันที่, ยอด และ reference (ไม่บังคับ)
- `provider + company + external ID` ห้ามซ้ำ ส่งซ้ำด้วยข้อมูลเดิมไม่สร้างเพิ่ม ถ้าข้อมูลต่างไปให้ปฏิเสธ (`CONFLICT`) **[เสนอ]**
- ถ้า invoice ใบเดียวใช้หลาย reservation ให้ ERP ส่งแยกรายการ โดยใช้ external ID คนละตัวและเลข invoice เดียวกันได้ **[เสนอ]**
- ยอดทุกที่**รวม VAT และยังไม่หักภาษี ณ ที่จ่าย (WHT)** ทั้งยอดจองและยอด invoice **[ยืนยันสำหรับ POC]** เช่น ค่าของ 100,000 + VAT 7,000 หัก WHT 3,000 ตัดงบ 107,000 แม้จ่าย vendor จริง 104,000
- การรับ invoice ยังไม่เปลี่ยนยอดงบ ยอดเปลี่ยนตอนจับคู่

### จับคู่ (Match)

- ทำได้เฉพาะ Accounting **[เสนอ]**
- 1 invoice จับคู่กับ 1 reservation ส่วน 1 reservation มีได้หลาย invoice
- Reservation ต้องเป็น `HELD` และ company กับ G/L source ของ budget ต้องตรงกับ invoice **[เสนอ]**
- `CONSUME` ตามยอด invoice ส่วนที่เหลืออยู่ใน Reserved เสมอ บัญชีไม่ต้องบอกว่าจบหรือยัง เพราะไม่รู้ว่า PO ปิดแล้วหรือไม่ **[ยืนยัน]**
- ยอด invoice เกินส่วนที่ยังจองอยู่: ปฏิเสธ และ invoice รออยู่ในรายการ กติกาว่าจะให้เกินได้อย่างไรยัง **[เปิด]** (คำถามข้อ 1 ใน `CLAUDE.md`)
- ถ้ายอดจองเปลี่ยนระหว่างที่บัญชีเปิดดูอยู่ ให้ปฏิเสธ (`STALE`) **[เสนอ]**
- ตัดจากปีงบของ reservation ไม่ดูวันที่ invoice ทำได้ในปี `OPEN` และ `CLOSING`

### ปิดคำขอ และ callback

ระบบต้นทาง (เช่น Procurement app) เป็นคนปิด เพราะรู้ว่า PO จบแล้วหรือยัง **[ยืนยัน]** จึงต้องรู้ว่าตัด invoice ไปแล้วเท่าไร:

1. ทุกครั้งที่ match หรือ undo Budget Service ส่ง event ไปให้ระบบต้นทาง: request ID, เลข invoice, ยอด, Used รวม และ Reserved ที่เหลือ **[เสนอ]**
2. Procurement app เทียบ Used กับยอด PO ถ้าครบแล้วจึงปิด PO
3. Procurement app เรียก release เพื่อปิดคำขอ

- ถ้าส่ง event ไม่สำเร็จให้ส่งซ้ำ และระบบต้นทางต้องถามสถานะล่าสุดเองได้ด้วย **[เสนอ]**
- ถ้าปิดก่อน invoice สุดท้ายถูก match จะ match ใบนั้นไม่ได้ ต้องจองใหม่
- แม้ใช้ครบยอดแล้ว คำขอยังเป็น `HELD` จนกว่าจะปิด **[เสนอ]** บัญชีปิดแทนได้จากหน้า Fiscal year

การปิดใช้ release เดิม คืนเฉพาะส่วนที่ยังไม่ตัดยอดจริง:

- เคยมี invoice แล้ว: สถานะเป็น `SETTLED` ส่วนที่ยังรอ approve เกินงบถูกตัดออกจากยอดที่ขอ
- ยังไม่มี invoice: สถานะเป็น `RELEASED` เหมือนเดิม

### แก้การจับคู่ผิด (Undo match)

- ทำได้เฉพาะ Accounting ในปี `OPEN` และ `CLOSING` ต้องใส่เหตุผล **[เสนอ]**
- Ledger ไม่ลบแถวเดิม แต่เพิ่ม `CONSUME` ติดลบ แล้ว invoice กลับไปรอจับคู่
- ถ้า reservation เป็น `SETTLED` ต้องจองส่วนที่คืนไปกลับมาด้วย และกลับเป็น `HELD` ถ้า Available ไม่พอให้ปฏิเสธ (`INSUFFICIENT`)

ตัวอย่าง undo งวดสุดท้ายหลังปิดแล้ว: `RESERVE` 5,000 และ `CONSUME` −95,000 ทำให้ Reserved กลับเป็น 100,000 และ Consumed เป็น 100,000

### ผลกับ flow เดิม

- **Update ยอดจอง:** ยอดรวมใหม่ต้องไม่ต่ำกว่ายอดจริงที่ตัดไปแล้ว
- **ขอเกินงบหลังมี invoice แล้ว:** ถ้า Approver reject ให้คืนเฉพาะส่วนที่เหลือ และสถานะเป็น `SETTLED`
- **ปิดปี:** ต้องจัดการ reservation ที่ค้างเหมือนเดิม และเตือนถ้ามี invoice ของปีนั้นหรือก่อนหน้าที่ยังไม่จับคู่ แต่ไม่ block **[เสนอ]** งวดที่มาหลัง `CLOSED` ต้องจองใหม่ในปีถัดไป

## 5. หน้าจอ

### Settle (เมนูใหม่)

Accounting ใช้งานได้ และ Viewer อ่านได้ **[เสนอ]** มี tab **Waiting** และ **Matched**

```text
Settle                                   [Waiting 3] [Matched]
Invoice    Source  Company    Vendor    Date    Amount
INV-2201   D365BC  Company A  Vendor X  10 Dec  100,000  [Match]

Match INV-2201, 100,000 THB
Search PR, RSV, budget or requester [______________]
(•) RSV-2016  PR-1042  Office laptops   Reserved 200,000  Used 0
( ) RSV-2011  PR-1038  Office supplies  Reserved 120,000  Used 0

100,000 will be used. 100,000 stays reserved until ProcureApp closes the request.
                                             [Cancel] [Match]
```

- แสดงเฉพาะ reservation ที่จับคู่ได้ ถ้า reference ตรงกับ `RSV-…` หรือ provider ID ให้ขึ้นเป็นรายการแรก แต่ไม่เลือกให้ **[เสนอ]**
- Tab Matched แสดง reservation กับสถานะ, คนที่จับคู่, เวลา และปุ่ม Undo match

### หน้าอื่น

- **Budget detail และ History (Use):** แสดงยอดที่ขอ, Used และ Reserved ที่เหลือ
- **History (Log):** 1 แถวต่อ 1 invoice เลข invoice อยู่ใน note และ undo แสดงเป็นยอดติดลบ
- **Budget Summary และ Excel:** ใช้ ledger เดิม ยอดตามวันจึงถูกต้องรวมถึง undo
- **Try a budget:** เปลี่ยนปุ่ม Settle เป็นฟอร์มจำลองการส่ง invoice จาก ERP แสดงเฉพาะตอน View as Accounting และปุ่ม Release เป็น Close เมื่อมี invoice แล้ว

## 6. ผลกับ code

- Migration ใหม่ `supabase/migrations/0010_erp_invoices.sql` ไม่แก้ file เดิม
- Table `erp_invoices` เก็บข้อมูล invoice, reservation ที่จับคู่, คนและเวลาที่จับคู่ เปิด RLS โดยไม่มี policy เหมือน table อื่น
- Ledger ยอมให้ `CONSUME` ติดลบ สูตรยอดเดิมใช้ต่อได้
- ความหมายใน `reservations`: `amount` คือยอดที่ขอ, `actual` คือยอดจริงสะสม, `held` คือส่วนที่ยังจองอยู่ รายการที่ยังไม่ปิดต้องได้ `amount = held + actual + over` เสมอ ต้องแก้ constraint และข้อมูลเดิมที่ `SETTLED` ให้ `held = 0`

| Function | หน้าที่ |
|---|---|
| `receive_invoice` | รับ invoice (Accounting ทำแทน adapter ใน POC) |
| `match_invoice` | จับคู่และตัดยอดจริง ใช้แทน `settle_reservation` |
| `unmatch_invoice` | Undo match |
| `update_reservation`, `release_reservation`, `approve_over_budget`, `reject_over_budget` | แก้ให้คิดยอดจริงที่ตัดไปแล้ว |
| `get_snapshot`, `reset_sample_data` | เพิ่ม invoice |

- ลบ `settle_reservation` เพื่อให้มีทางตัดยอดจริงทางเดียว **[เสนอ]** app version เดิมจะ settle ไม่ได้ช่วงสั้นๆ ระหว่าง migrate กับ deploy
- Lock ตามลำดับ year, budget, reservation, invoice
- ผู้กระทำใน ledger คือ ERP ที่ส่ง invoice คนที่จับคู่เก็บใน `erp_invoices` ส่วน undo ใช้ชื่อบัญชีที่ทำ
- แก้ `src/server/functions.js`, `src/sources.js`, `docs/db-contract.md` และ `CLAUDE.md`
- ข้อมูลตัวอย่างมี invoice ที่รอจับคู่ และ reservation ที่แบ่งจ่าย

## 7. Test ที่ต้องมี

- 200,000 แบ่งจ่าย 100,000 และ 95,000 ยอดถูกต้องทุกขั้น และคืน 5,000 เฉพาะตอนปิด
- ส่ง invoice ซ้ำไม่สร้างเพิ่ม ส่งซ้ำด้วยยอดต่างถูกปฏิเสธ และจับคู่ invoice เดิม 2 ครั้งไม่ได้
- ยอดเกิน, company หรือ source ไม่ตรง และ role อื่น ถูกปฏิเสธโดยยอดไม่เปลี่ยน
- Undo ทั้งแบบที่ยังไม่ปิดและปิดแล้ว ยอดกลับถูกต้อง และถูกปฏิเสธถ้าเงินที่คืนถูกใช้ไปแล้ว
- Update, release, approve และ reject หลังมี invoice งวดแรก
- ปี `CLOSING` จับคู่ได้ และปี `CLOSED` จับคู่ไม่ได้
- ยอดใน list, detail, ledger, Budget Summary และ export ตรงกัน
- `bun run test` และ `bun run build` ผ่าน และลองสลับ role ตาม checklist ใน `CLAUDE.md`

## 8. คำถามที่ยังเปิด

ไม่ block POC แต่ต้องตอบก่อนต่อ ERP จริง:

1. ใช้ยอดรวม VAT กับทุก company ได้ไหม? ถ้าขอคืน VAT ได้ G/L ใน ERP มักเป็นยอดก่อน VAT ยอดงบจึงอาจไม่ตรงกับ G/L
2. ERP ส่ง invoice ตอนบันทึกหรือตอนจ่าย?
3. Invoice สูงกว่ายอดที่จองทำอย่างไร?
4. Invoice ที่ถูกยกเลิกหรือมี credit note หลังจับคู่แล้วทำอย่างไร? POC ให้ undo เอง
5. D365BC และ Peak ส่งข้อมูลใน section 4 ได้ครบไหม และเก็บ `RSV-…` ได้ไหม?
