# ข้อมูลการใช้งบจากระบบอื่น: design

สถานะ: approve แล้ว (2026-12-28) ยังไม่มีการแก้ code

ป้ายกำกับ: **[ยืนยัน]** เจ้าของงานตัดสินใจแล้ว / **[เสนอ]** ผู้ออกแบบเลือกให้ แก้ได้ตอน review

## 1. ปัญหา

Site นี้เป็น backoffice ส่วนการใช้งบมาจากระบบอื่น เช่น ProcureApp log จึงต้องบอกได้ว่าระบบไหนขอ เป็นเอกสารประเภทไหน ใครขอ และเท่าไร ตอนนี้ยังไม่มีประเภทเอกสารกับ note และแก้ยอดที่จองไว้ไม่ได้

**หลักการ [ยืนยัน]:** เนื้อหาของ PR เป็นเรื่องของ ProcureApp Budget Service รู้แค่ว่าขอ reserve เท่าไร และยอมให้ update ได้

**ไม่ทำในรอบนี้**

- API จริง และการยืนยันตัวตนของ provider
- ช่อง Description (ตัดออก **[ยืนยัน]** รายละเอียดใส่ใน note ได้)
- ติดตามว่าเนื้อหาใน PR เปลี่ยนอะไร

## 2. ข้อมูล

| ช่อง | ตัวอย่าง | บังคับ | มาจาก |
|---|---|---|---|
| provider | ProcureApp | ใช่ | ระบบต้นทาง |
| providerId | `pr_8f3k` | ใช่ | ระบบต้นทางสร้าง **[ยืนยัน]** |
| type | Purchase Request | ใช่ | ระบบต้นทาง |
| requestor, budget, year, amount | Somchai, `bgt_…`, 2026, 5,000 | ใช่ | ระบบต้นทาง |
| note | อะไรก็ได้ | ไม่ | ระบบต้นทาง |
| requestId | `RSV-2016` | - | Budget Service สร้าง **[ยืนยัน]** ใช้เลข reservation เดิม |

รายการ provider และ type อยู่ใน code และเช็กที่ server ส่วน database เก็บเป็นข้อความธรรมดา ไม่มี table หรือ constraint คุม **[ยืนยัน]**

## 3. กติกา

### Reserve

- `provider + providerId` ห้ามซ้ำ และ 1 providerId = 1 การจอง ถ้า PR ใบเดียวใช้ 2 budget หรือจองใหม่หลัง release ต้องใช้ providerId ใหม่ **[เสนอ]**
- ส่งซ้ำด้วย budget, ปี และยอดเดิม: คืน requestId เดิม ไม่จองเพิ่ม
- ส่ง providerId เดิม แต่ budget, ปี หรือยอดต่างจากค่าปัจจุบัน: ปฏิเสธ และบอกให้ใช้ update **[เสนอ]** เพราะถ้าคืนรายการเดิมเงียบๆ ต้นทางจะเข้าใจว่ายอดใหม่จองแล้ว

### Update

- อ้างด้วย requestId ส่ง**ยอดรวมใหม่**กับ note เท่านั้น ส่งซ้ำแล้วยอดไม่เปลี่ยน
- เพิ่มยอด: จองส่วนต่างทันทีเท่าที่มี ส่วนที่ไม่พอรอ Approver
- ลดยอด: ลดส่วนที่รอ approve ก่อน แล้วคืนส่วนที่เหลือเข้างบ
- แก้ได้เฉพาะ `HELD` และ `PENDING_APPROVAL`
- ปี `OPEN` เพิ่มและลดได้ ปี `CLOSING` ลดได้อย่างเดียว ปี `CLOSED` แก้ไม่ได้ **[เสนอ]**
- ยอดต้องมากกว่า 0 ถ้าไม่ใช้แล้วให้ release
- ถ้ายอดเปลี่ยนระหว่างที่ Approver เปิดดูอยู่ การ approve จะถูกปฏิเสธและให้ดูยอดใหม่ก่อน **[เสนอ]**
- Budget, ปี และ requestor เปลี่ยนไม่ได้ ให้ release แล้วจองใหม่ **[เสนอ]**

### Settle และ release

- อ้างด้วย requestId พร้อมบอก provider ที่สั่ง ซึ่งอาจต่างจากผู้จอง เช่น D365BC และใส่ note ได้
- กติกายอดเดิมไม่เปลี่ยน

## 4. แนวทางเก็บ log

| แนวทาง | ข้อดี | ข้อเสีย |
|---|---|---|
| **A. เพิ่มช่องใน ledger และ reservation** | log กับยอดมาจากที่เดียวกัน จึงตรงกันเสมอ | action ที่ไม่มีเงินขยับไม่มีแถวใน log |
| B. แยก table เป็น usage log | เห็นครบทุก action | ต้องดูแลให้ตรงกับ ledger เพิ่ม |

เลือก **A [เสนอ]** เพราะเราสนใจแค่ยอดที่ขอ reserve การจองตอนงบเหลือ 0 ยังเห็นได้ใน Reservations และ Approval inbox

Ledger ยังเป็น append-only การ update เพิ่มแถว `RESERVE` หรือ `RELEASE` ด้วยส่วนต่าง:

```text
28 Dec  ProcureApp  Purchase Request  pr_8f3k  Reserve  -5,000
29 Dec  ProcureApp  Purchase Request  pr_8f3k  Reserve  -2,000  "Added 1 item"
30 Dec  D365BC      Purchase Request  pr_8f3k  Settle    6,800
30 Dec  D365BC      Purchase Request  pr_8f3k  Release    +200
```

## 5. หน้าจอ

- **History:** แยก usage ออกจาก log เพราะเป็นคนละเรื่อง **[ยืนยัน]** tab **Use** มี 1 แถวต่อ 1 คำขอ แสดงยอดล่าสุดและไม่แสดงการ update ส่วน tab **Log** มีทุก action ทั้งสอง tab แสดง provider, type, providerId, requestId, requestor และ note และ filter ตาม provider กับ type ได้ **[เสนอ]**
- **Budget detail, Approval, Budget Summary และ Excel:** แสดงข้อมูลชุดเดียวกัน
- **Try a budget:** เลือก provider กับ type, ใส่ providerId กับ note และ update ยอดของรายการที่ยังไม่จบได้

## 6. ผลกับ code

- Migration ใหม่ `supabase/migrations/0008_usage_source.sql` ไม่แก้ file เดิม
- `reservations` เพิ่ม type และ note ล่าสุด ส่วน `ledger_entries` เพิ่มแค่ note เพราะช่อง `actor` เดิมเก็บชื่อ provider ที่สั่งอยู่แล้ว
- ชื่อ `source_system` และ `source_ref` ใน database ใช้ต่อ โดยหมายถึง provider และ providerId **[เสนอ]** เพื่อให้ app version เดิมทำงานได้ระหว่าง migrate กับ deploy
- Function ใหม่ `update_reservation` และแก้ `reserve_budget`, `settle_reservation`, `release_reservation`, `approve_over_budget`, `get_snapshot`, `reset_sample_data` parameter ใหม่ต้องมีค่าเริ่มต้น
- ข้อมูลตัวอย่าง: ค่าใน source system ที่จริงๆ เป็นประเภทเอกสาร เช่น "Purchase Request" ย้ายไปเป็น type แล้วใส่ provider แทน
- แก้ `docs/db-contract.md` และ `CLAUDE.md`

## 7. Test ที่ต้องมี

- จองแล้ว type และ note ถูกเก็บ และ provider กับ type ที่ไม่อยู่ในรายการถูก server ปฏิเสธ
- ส่ง reserve ซ้ำไม่จองเพิ่ม และส่งซ้ำด้วยยอดหรือ budget อื่นถูกปฏิเสธ
- Update เพิ่ม, เพิ่มเกินงบ, ลด, ลดขณะรอ approve และส่งซ้ำ ยอดถูกต้องทุกกรณี
- Update รายการที่ settle หรือ release แล้วไม่ได้ และปี `CLOSING` เพิ่มยอดไม่ได้
- Settle โดย provider อื่น แสดง provider นั้นใน log
- ยอดใน list, detail, ledger และ export ตรงกัน
- `bun run test` และ `bun run build` ผ่าน และลองสลับ role ตาม checklist ใน `CLAUDE.md`
