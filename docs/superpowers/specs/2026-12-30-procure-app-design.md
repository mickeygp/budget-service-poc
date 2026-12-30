# procureApp: design

สถานะ: groom กับเจ้าของงานแล้ว (2026-12-30) และสั่งให้ลองทำใน POC

ป้ายกำกับ: **[ยืนยัน]** เจ้าของงานตัดสินใจแล้ว / **[เสนอ]** ผู้ออกแบบเลือกให้ แก้ได้ / **[เปิด]** ยังไม่มีคำตอบ

## 1. เป้าหมาย

- รวมของที่มีอยู่เข้าเป็นโปรแกรมหลักชื่อ procureApp มี 3 เมนูคือ Project, Process และ Budget **[ยืนยัน]**
- เห็นเงินเดินครบเส้น: ขอซื้อ, จองงบ, สั่งซื้อ, รับของ, จับคู่ invoice และคืนส่วนที่เหลือ
- Process ทำแค่ส่งต่อไป step ถัดไปให้ง่ายที่สุด **[ยืนยัน]**
- Budget Service ยังเป็นระบบที่แยกออกไปได้ เพราะสุดท้ายจะเป็นคนละ app **[ยืนยัน]**

**ไม่ทำในรอบนี้:** Blanket PO, จ่ายด้วยบัตร, subscription, สกุลเงินอื่น, serial number, แนบ file, approve ตามระดับยอดเงิน, draft และการแก้ PR, callback หรือ API จริง

**ที่มา:** prototype ProcureFlow (2026-11) ใช้เป็นแนวทาง จุดที่ขัดกับที่ตกลงกันภายหลังให้ยึดของใหม่:

| เรื่อง | Prototype | ที่ใช้ |
|---|---|---|
| ส่วนต่าง PR กับ PO | คืนงบทันทีที่ออก PO | จองไว้จนปิด **[ยืนยัน]** |
| ตัดยอดจริง | จัดซื้อแนบ invoice | ERP ส่ง invoice แล้วบัญชีจับคู่ใน Settle **[ยืนยัน]** |
| ยอด | ก่อน VAT | รวม VAT **[ยืนยันสำหรับ POC]** |
| Project | เป็นก้อนงบที่ PR เลือกตัด | PR เลือกแค่ budget **[ยืนยัน]** |

## 2. แนวทาง

### แยกระบบแค่ไหน

| แนวทาง | ผล |
|---|---|
| A. แยกแค่เมนู | เร็วสุด แต่ข้อมูลปนกัน แยก app ทีหลังยาก |
| **B. repo และ database เดียว แยก table กับ function [ยืนยัน]** | ลองได้เร็ว และเห็นชัดว่าแยก app แล้วต้องมี API อะไรบ้าง |
| C. แยก app และต่อผ่าน API | ใกล้ของจริงสุด แต่ต้องทำ API, auth และ retry ก่อน |

### PR กลายเป็น PO อย่างไร

| แนวทาง | ผล |
|---|---|
| Forward 1:1 | ง่ายสุด แต่ซื้อรวมหลาย PR ไม่ได้ |
| **To order: เลือกรายการมารวมหรือแยก PO [ยืนยัน]** | ตรงกับงานจริง ต้องจองงบต่อรายการ |

### Invoice ใบเดียวที่ใช้หลายการจอง

| แนวทาง | ผล |
|---|---|
| **แบ่งยอดใน Settle [ยืนยัน]** | ไม่ต้องพึ่ง ERP |
| ให้ ERP แยกรายการมา | ไม่ต้องแก้ Settle แต่ไม่รู้ว่า ERP ทำได้ไหม |

## 3. เมนู

```text
procureApp
├─ Project            (Project Request เดิม)
├─ Process
│  ├─ Purchase request (PR)
│  ├─ Purchase order (PO)     tab: To order, Orders
│  └─ Goods receipt (GR)
└─ Budget
   └─ Budget list … Attributes เหมือนเดิมทุกเมนู [ยืนยัน]
```

## 4. Step, คนทำ และผลกับงบ

| Step | View as | เรียก Budget Service | ผลกับงบ |
|---|---|---|---|
| Submit PR | Budget Owner | Reserve ต่อรายการ | จองเต็มยอด PR |
| ส่วนที่เกินงบ | Approver | เหมือนเดิม | เหมือนเดิม |
| Approve PR | Manager ของแผนกผู้ขอ | - | - |
| Reject PR | Manager ของแผนกผู้ขอ | Release ทุกรายการ | คืนทั้งใบ |
| To order → Issue PO | Procurement (role ใหม่) **[ยืนยัน]** | ส่งเลข PO กับยอดไปผูกกับการจอง | ไม่เปลี่ยน |
| Send to vendor | Procurement | - | - |
| Receive (GR) | ผู้ขอ หรือ Procurement รับแทน | - | ไม่เปลี่ยน |
| Match invoice | Accounting ใน Settle | Match | ตัดยอดจริง |
| Close PO | Procurement | Release | คืนส่วนที่เหลือ |

Procurement รับของแทนได้ **[เสนอ]** เพราะ View as มี Budget Owner คนเดียว รายการของคนอื่นจึงไม่มีใครรับ

ทุก role เปิดเมนู Process ได้ แต่ Budget Owner เห็นเฉพาะ PR ของตัวเอง และ Manager เห็นเฉพาะแผนกที่ดูแล PO และ GR เห็นตาม PR ที่เห็น **[เสนอ]** Procurement อ่าน Budget list, Budget Summary และ History ได้ แต่แก้ไม่ได้

## 5. กติกา

### PR

- 1 PR มีหลายรายการ แต่ละรายการมี item, จำนวนเต็ม, ราคาต่อหน่วยรวม VAT และ budget ของตัวเอง ทั้งใบใช้ vendor และปีงบเดียวกัน **[เสนอ]**
- เลือกได้เฉพาะ budget ที่ผู้ขอใช้ได้ และ Pool ใช้ไม่ได้ ตามกติกาเดิม
- Submit แล้วจองทุกรายการพร้อมกัน ถ้ารายการใดจองไม่ได้ ไม่มีรายการใดถูกจอง **[เสนอ]**
- Provider ID คือ ID ของรายการ เช่น `PR-0403-1`
- สถานะ: `SUBMITTED → APPROVED` หรือ `REJECTED` Reject ต้องมีเหตุผล และแก้ต่อไม่ได้ ต้องเปิดใบใหม่ **[เสนอ]**

### To order และ PO

- รายการเข้า To order เมื่อ PR ถูก approve, การจองเป็น `HELD` และยังสั่งไม่ครบ
- รวมใน PO เดียวได้เมื่อ vendor, company และ G/L source ตรงกัน **[เสนอ]** เพราะ invoice จับคู่ข้าม company หรือ source ไม่ได้
- จำนวนและราคาต้องไม่เกิน PR ถ้าราคาสูงกว่า ให้ยกเลิกรายการแล้วเปิด PR ใหม่ **[ยืนยัน]**
- Procurement ยกเลิกส่วนที่ยังไม่สั่งได้ โดยใส่เหตุผล
- สถานะ: `ISSUED → SENT → CLOSED` หรือ `CANCELLED` ยกเลิกได้เฉพาะ PO ที่ยังไม่รับของ รายการกลับไป To order และงบยังจองอยู่ **[เสนอ]**

### GR

- รับได้หลังส่ง PO ให้ vendor แล้ว รับบางส่วนได้ แต่เกินที่สั่งไม่ได้

### Close และการคืนงบ

- ปิด PO ได้แม้รับของหรือ invoice ยังไม่ครบ แต่ระบบเตือนและต้องใส่เหตุผล **[ยืนยัน]** ของที่ยังไม่ได้รับจะไม่กลับไป To order
- รายการหนึ่งคืนงบเมื่อไม่มีจำนวนเหลือให้สั่ง และ PO ทุกใบที่มีรายการนั้นปิดหรือยกเลิกแล้ว
- "Invoice ครบ" ดูต่อรายการ: ยอดที่ใช้จริงของการจองต้องไม่ต่ำกว่ามูลค่าที่รับแล้วของรายการนั้นจากทุก PO
- ถ้า Undo match หลังคืนงบแล้ว การจองจะเปิดใหม่ตามกติกาเดิม Procurement กด Return budget เพื่อปิดอีกครั้ง **[เสนอ]**

ตัวอย่าง: PR 5 × 40,000 = 200,000, PO 5 × 39,000 = 195,000, invoice 100,000 และ 95,000 เมื่อปิด PO คืน 5,000

### Settle

- 1 invoice แบ่งไปหลายการจองได้ ยอดรวมต้องเท่ายอด invoice สำเร็จหรือไม่สำเร็จทั้งใบ **[ยืนยัน]**
- แต่ละส่วนใช้กติกาเดิม: `HELD`, company และ source ตรงกัน และไม่เกินยอดที่ยังจองอยู่
- ถ้าเลข reference ของ invoice ตรงกับเลข PO ให้เติมยอดที่แนะนำไว้ บัญชีแก้ได้ก่อนกด Match **[เสนอ]**
- Undo ทำทั้งใบ

### เส้นแบ่งของ 2 ระบบ

Process ใช้ Budget Service ได้แค่ 4 อย่าง ซึ่งจะกลายเป็น API เมื่อแยก app:

1. `reserve_budget`
2. `release_reservation`
3. `set_reservation_ref`: ผูกเลขเอกสารกับยอดที่คาดไว้ Budget Service เก็บไว้ให้ค้น โดยไม่รู้ว่าเป็น PO
4. อ่านสถานะ: status, used และ held

`update_reservation` ยังไม่มี step ไหนใช้ เพราะ PO ไม่เปลี่ยนยอดจอง

- Process เรียกในนาม actor `procure-app` (role `provider`)
- การจองที่ `procure-app` สร้าง คนอื่นแก้หรือ release แทนไม่ได้ รวมถึงใน Try a budget และ Fiscal year ให้ทำจาก Process **[เสนอ]** Approver ยังตัดสินส่วนที่เกินงบได้
- Table ของ Process ไม่มี foreign key ไปที่ table ของ Budget
- ใน POC ทั้ง 2 ฝั่งอยู่ใน transaction เดียวกัน เมื่อแยก app ต้องมี retry และ idempotency โดยใช้ provider ID

## 6. Map ของรายการ

ไม่เก็บ project ใน PR **[ยืนยัน]** Map สร้างจาก ID ที่แต่ละขั้นเก็บอยู่แล้ว โดยใช้รายการใน PR เป็นแกน

```text
Project ─► Budget ─► รายการ PR + RSV ─► PO ─► GR ─► Invoice
```

| ช่วง | เชื่อมด้วย |
|---|---|
| Project → Budget | Plan, Adjust และ Transfer ของ project ที่ approve แล้ว และแถว Use as is ในปีงบเดียวกัน |
| Budget → รายการ PR | budget ที่เลือก |
| รายการ PR → การจอง | provider ID |
| รายการ PR → PO → GR | ID ของรายการ |
| การจอง → Invoice | การจับคู่ใน Settle |

- แสดงในหน้า PR และ PO เฉพาะรายการของใบนั้น
- งบที่หลาย project ใช้ร่วมกันแสดงทุก project พร้อมป้าย Shared budget **[ยืนยัน]** ถ้าต้องรู้แน่นอนว่า PR เป็นของ project ไหน ให้แยกงบ
- รายการที่แบ่งไปหลาย PO: invoice อยู่ใต้ PO ที่เลขตรงกับ reference ถ้าไม่ตรงให้แสดงที่ระดับรายการ

## 7. ผลกับ code

- Migration ใหม่ `0011_procure_app.sql` ไม่แก้ file เดิม
- Table ของ Process: `purchase_requests`, `purchase_request_lines`, `purchase_orders`, `purchase_order_lines`, `goods_receipts`, `goods_receipt_lines`
- Table ของ Budget: `erp_invoice_matches` แทน `erp_invoices.reservation_id`, `reservation_refs` และ column `reservations.managed`
- `match_invoice` เปลี่ยน parameter จาก reservation เดียวเป็นรายการ จึงต้อง migrate กับ deploy ใกล้กัน
- `src/process.js` คือการคำนวณ, `src/processView.js` คือ view model และ `src/Process.jsx` คือหน้าจอ
- ข้อมูลตัวอย่าง: PR ของ Marketing และ IT ที่ approve แล้ว vendor เดียวกัน เพื่อลองรวม PO

## 8. Test ที่ต้องมี

- เส้นหลักตั้งแต่ PR จนคืนงบ ยอดถูกทุกขั้น
- PR ที่บางรายการจองไม่ได้ ไม่เหลือการจองค้าง
- 1 รายการแบ่ง 2 PO คืนงบเมื่อใบสุดท้ายปิด และ PO ที่รวม 2 PR
- เกินจำนวน, เกินราคา, ต่าง vendor และ role ที่ไม่มีสิทธิ์ ถูกปฏิเสธโดยข้อมูลไม่เปลี่ยน
- ปิดโดยยังไม่ครบต้องมีเหตุผล และ Undo match หลังปิดแล้วปิดใหม่ได้
- Invoice ที่แบ่งยอด: ยอดรวมไม่ตรงถูกปฏิเสธ และ Undo คืนครบทุกการจอง

## 9. คำถามที่ยังเปิด

1. Invoice มาหลังปิด PO แล้วทำอย่างไร? ตอนนี้จับคู่ไม่ได้
2. Invoice สูงกว่าราคา PO ทำอย่างไร? ตอนนี้ได้ถึงยอดที่จองไว้
3. ผู้ขอถอน PR ที่ส่งแล้วได้ไหม? ตอนนี้ให้ Manager reject
4. Approve PR ตามระดับยอดเงินไหม? Prototype มี แต่รอบนี้ใช้ Manager คนเดียว
5. Vendor มาจากระบบไหน? ตอนนี้เป็นรายการตัวอย่างใน app
