# procureApp และ Budget Service: knowledge สำหรับ Claude Code

สรุป ณ 2026-12-30 จาก grooming doc (2026-12-22) และการ groom ต่อผ่าน prototype
ถ้า doc เดิมขัดกับไฟล์นี้ ให้ยึดไฟล์นี้ (ดูหัวข้อ 9)

ระดับความแน่ใจที่ใช้ในไฟล์นี้:

- **[ยืนยัน]** เจ้าของงานตัดสินใจแล้ว ห้ามเปลี่ยนเองโดยไม่ถาม
- **[สมมติ]** ใส่ไว้ใน prototype เพื่อให้ทำงานได้ ยังไม่มีใครยืนยันตรงๆ ถามก่อนทำเป็น production
- **[เปิด]** ยังไม่มีคำตอบ ห้ามเดา

## 1. สถานะปัจจุบัน

- Repo นี้เป็น **POC** ใช้ข้อมูลตัวอย่าง ข้อมูลอยู่ใน Postgres และ business rule อยู่ใน database function ยังไม่มี API สำหรับ consumer system
- **ไม่มี sign-in [ยืนยัน]:** ใครเปิดหน้าได้ก็แก้ข้อมูลได้ จึงใช้เฉพาะข้อมูลตัวอย่าง และมีปุ่ม Reset sample data ที่ reset ให้ทุกคน
- Production: https://budget-service-poc.vercel.app
- GitHub: `mickeygp/budget-service-poc` (**public**) branch `main` เชื่อมกับ Vercel project `budget-service-poc` ใน team `mickeygps-projects` แผน Hobby
- Push เข้า `main` = deploy production ดังนั้นห้าม push โดยไม่ได้รับอนุญาต
- ห้ามใส่ข้อมูลงบจริง, secret หรือชื่อลูกค้าใน repo นี้
- "View as" เป็นแค่การจำลอง role ไม่ใช่ access control
- ต้นแบบเดิมเป็น design canvas ที่แยกจาก repo แก้ที่นี่แล้ว canvas ไม่เปลี่ยนตาม
- Database ของ POC คือ **Supabase [ยืนยัน]** ส่วน stack ของระบบจริงยังไม่ได้เลือก **[เปิด]**

## 2. กติกาการทำงาน

- ตอบผู้ใช้เป็น**ภาษาไทย** เก็บ technical term, code และชื่อเฉพาะเป็นภาษาอังกฤษ คำทับศัพท์ให้เขียนคำอังกฤษ (server, deploy, update)
- **ข้อความใน UI เป็นภาษาอังกฤษทั้งหมด [ยืนยัน]**
- เน้น functionality ก่อนความสวยงาม
- จำนวนเงินที่**ลดเป็นสีแดง** (`#A3231B`) ที่**เพิ่มเป็นสีเขียว** (`#117A45`) พร้อมเครื่องหมาย +/− เสมอ **[ยืนยัน]**

## 3. ระบบนี้คืออะไร

POC นี้ชื่อ **procureApp** มี 3 เมนู **[ยืนยัน]:** Project (Project Request เดิม), Process (PR, PO, GR) และ Budget (Budget Service ทุกหน้าที่เหลือ)
Process กับ Budget Service จะแยกเป็นคนละ app ในอนาคต **[ยืนยัน]** ตอนนี้อยู่ repo และ database เดียวกัน แต่แยก table กับ function และคุยกันผ่าน 4 function เท่านั้น (ดู Process ในหัวข้อ 6)

Budget Service คือ **budget control** (commitment / encumbrance accounting) ไม่ใช่ FP&A และไม่ใช่ระบบลงบัญชี ทุกการใช้จ่ายต้องผ่าน service นี้ **[ยืนยัน]**

```text
Consumer systems ──► Budget Service ──► Adapter ──► D365BC / Peak
 (reserve)            (gate + approval)  (event)     (book of record)
                          ▲                              │
                          └────────── actual ◄───────────┘
```

- D365BC และ Peak เป็น **G/L account source** ระบบต้องรองรับหลาย source
- ข้อมูล G/L account, company, department และคน ดึงจากระบบอื่นผ่าน adapter ไม่ให้พิมพ์เอง
- Journal, accrual, reversal และ invoice เป็นงานของ Accounting ใน ERP อยู่นอก scope
- Reservation มาจาก consumer system ผ่าน API เท่านั้น หน้า "Try a budget" เป็นหน้าทดสอบ ไม่ใช่ feature จริง

### คำศัพท์

| คำ | ความหมาย |
|---|---|
| Amount | ยอดงบของปีนั้น |
| Provider | ระบบที่ส่งคำขอมา เช่น ProcureApp หรือ ERP ที่ส่งยอดจริงกลับมา |
| Provider ID | ID ของคำขอที่ provider สร้างเอง |
| Request ID | เลข reservation (`RSV-…`) ที่ Budget Service สร้างและคืนให้ provider ใช้อ้างอิงต่อ |
| Usage / Log | Usage คือใครขอตัดงบเท่าไร 1 แถวต่อ 1 คำขอ ส่วน log คือทุก action ที่เกิดขึ้น |
| Reserve | กันเงินไว้ก่อนใช้จริง |
| PR / PO / GR | ใบขอซื้อ, ใบสั่งซื้อ และใบรับของ ใน Process |
| To order | รายการใน PR ที่ approve แล้วและยังสั่งไม่ครบ เลือกมารวมหรือแยกเป็น PO ได้ |
| Match | จับคู่ invoice จาก ERP กับ reservation: `CONSUME` ตามยอด invoice 1 reservation มีได้หลาย invoice |
| Close / Settle | ระบบต้นทางปิดคำขอที่มี invoice แล้ว: `RELEASE` ส่วนที่เหลือ เช่น จอง 200,000 ใช้จริง 195,000 คืน 5,000 |
| Release | คืนเงินที่จองกลับเข้างบ เพราะยกเลิกหรือใช้ไม่หมด |
| Transfer | ย้ายเงินระหว่าง budget |
| Pool | งบที่กันเงินก้อนไว้ก่อนโดยยังไม่มี G/L account ใช้หรือจองไม่ได้จนกว่าจะ Split |
| Split | แตกเงินจาก Pool เป็นงบ Standard ที่สร้างใหม่ |
| Project Request | คำขอ budget ทั้งหมดของ project หนึ่งในใบเดียว (`PRJ-…`) เป็นคำขอ ไม่ใช่ attribute ของ budget |
| Project uses | ยอดที่ project จะใช้: เงินใหม่ + เงินที่ย้ายมา + เงินที่มีอยู่แล้วในงบ |
| **Owner** | **คน แผนก หรือ company ที่ "ใช้" งบได้** ไม่ใช่คนที่สร้างหรือดูแลงบ |

## 4. Domain model

```text
Budget              id (uid), type STANDARD | POOL, name, companyId, glAccountId?, owners[], attributes{}, lastYear?
YearlyAmount        budgetId + year (ยอดคำนวณจาก ledger)
LedgerEntry         append-only: ALLOCATE | ADJUST | TRANSFER_IN | TRANSFER_OUT
                                 | RESERVE | RELEASE | CONSUME, note?
Reservation         budgetId, year, amount, held, over, status, sourceSystem (provider), sourceRef (provider ID),
                    type, note?, requester
ErpInvoice          company, source, externalId, number, vendor, date, amount, reference?, matches[]{reservation, amount}, matchedBy, matchedAt
PurchaseRequest     year, department, requester, title, vendor, status, lines[]{item, qty, price, budget, reservation, dropped}
PurchaseOrder       vendor, company, source, status, lines[]{requestLine, qty, price}
GoodsReceipt        order, receivedBy, lines[]{orderLine, qty}
Transfer            from, to, year, amount, reason, status, decision
Split               pool, year, note, lines[] (งบใหม่ + ยอด)
Plan                company, department, year, lines[], versions[], status
Adjustment          company, department, year, reason, lines[], versions[], status
ProjectRequest      company, department, year, head{title, description, start, end, projection, cost},
                    lines[] (NEW | CHANGE | TRANSFER | USE), versions[], status
                    Plan, Adjustment และ Transfer ที่มาจาก project เก็บ projectId
FiscalYear          year, status OPEN | CLOSING | CLOSED
AttributeDefinition key, type list | text, options[], isDefault
GLAccount           companyId, source, code, name
```

```text
Amount    = ALLOCATE + ADJUST + TRANSFER_IN − TRANSFER_OUT
Reserved  = RESERVE − RELEASE − CONSUME
Available = Amount − Reserved − Consumed
```

ส่วนที่เกินงบและรอ approve แสดงแยก ยังไม่หักจาก Available

### Budget

- ระบบสร้าง **Budget ID (uid)** เอง ผู้ใช้แก้ไม่ได้ และ consumer ใช้ ID นี้อ้างอิง **[ยืนยัน]**
- **ไม่มี Budget code แล้ว [ยืนยัน]** ห้ามเพิ่มกลับ (คนละอย่างกับ G/L account code ที่ยังใช้อยู่)
- ชื่อห้ามซ้ำใน company เดียวกัน ข้าม company ซ้ำได้ **[ยืนยัน]** (POC เทียบโดยไม่สนตัวพิมพ์เล็กใหญ่)
- Budget เป็นตัวตนถาวร ใช้ ID เดิมทุกปี สิ่งที่เปลี่ยนตามปีคือยอด ไม่มี carry-forward **[ยืนยัน]**
- มี 2 type: **Standard** ต้องมี G/L account และใช้งบได้ ส่วน **Pool** ไม่มี G/L account และใช้ไม่ได้จนกว่าจะ Split **[ยืนยัน]** เปลี่ยน type หลังสร้างไม่ได้ **[สมมติ]**
- งบ Standard 1 budget ผูกกับ G/L account เดียว แต่หลาย budget ใช้ G/L account เดียวกันได้ (N:1) **[ยืนยัน]**
- เมื่อถูกใช้แล้ว ชื่อ, company และ G/L account จะ lock ส่วน owners, attributes, ยอดรายปี และ transfer ยังเปลี่ยนได้ "ใช้แล้ว" ใน POC หมายถึงมี reservation อย่างน้อย 1 รายการ สำหรับ Pool หมายถึง Split ไปแล้วอย่างน้อย 1 ครั้ง **[สมมติ]**

### Company

- เป็น **main data และ required** ไม่ใช่ attribute 1 budget มี 1 company **[ยืนยัน]**
- G/L account ขึ้นกับ company: identity คือ `(company, source, code)` เลขเดียวกันใน 2 company อาจเป็นคนละบัญชี
- 1 company ใช้ได้ทั้ง D365BC และ Peak **[ยืนยัน]**
- แต่ละ company มี department ของตัวเอง: identity คือ `(company, department)` **[ยืนยัน]**
- ทุก company ใช้ THB และเริ่มปีงบเดือนเดียวกัน **[ยืนยัน]**
- ไม่มีค่าใช้จ่ายที่หลาย company หารกัน **[ยืนยัน]**
- Company ของ budget กับ owner แบบ company เป็นคนละเรื่อง งบของ A ให้คนของ B ใช้ได้

### Owners และ attributes

- Owner เป็น person, department หรือ company และมีได้หลายราย ส่วน level จะเพิ่มทีหลัง **[ยืนยัน]**
- คนที่ไม่ใช่ owner ต้อง**มองไม่เห็น** budget นั้นตอนขอใช้งบ **[ยืนยัน]**
- Default attributes: `category`, `costType` (ตัด `department` และ `project` ออกแล้ว ห้ามเพิ่มกลับ) เพิ่มเองได้ในเมนู **Attributes** ที่แยกออกมา ไม่ใช่ในฟอร์ม budget **[ยืนยัน]**
- Project Request ไม่ใช่เหตุผลให้เพิ่ม attribute `project` กลับมา ดูว่าใบไหนมาจาก project ไหนจาก `projectId` ของใบ
- Attributes ไม่ required ใส่ทีหลังได้ แม้งบถูกใช้แล้ว **[ยืนยัน]**
- Accounting ดูแลตัวเลือกของ `category` เอง
- ลบ option หรือ attribute ที่ถูกใช้อยู่ไม่ได้ **[สมมติ]**

## 5. Roles

| Role | เห็นข้อมูล | ทำได้ |
|---|---|---|
| Accounting | ทุก company | สร้าง/แก้ budget, เปลี่ยนยอด, Split Pool, transfer, approve Plan/Adjust, ปิดปี, จัดการ Attributes, อ่าน Project Request ที่ส่งแล้ว |
| Manager | แผนกที่ดูแล | สร้าง Project Request, Plan และ Adjust, ดู list และ history |
| Budget Owner | งบที่ตัวเองใช้ได้ | ดู list และ history, ใช้งบผ่านระบบต้นทาง |
| Approver | ทุก company | approve Project Request, การใช้เกินงบ และ transfer |
| Procurement | ทุก company | To order, ออก ส่ง ยกเลิก และปิด PO, รับของแทนผู้ขอ ใน Budget อ่านได้เฉพาะ Budget list, Summary และ History **[ยืนยัน role]** |
| Viewer / Auditor | ทุก company | อ่านอย่างเดียว |

- **เฉพาะ Accounting ที่สร้าง budget ได้ [ยืนยัน]** Manager ทำได้แค่ส่งคำขอ
- Manager 1 คนดูแลได้หลาย company **[ยืนยัน]** ให้เก็บ scope เป็นรายการ `(company, department)`
- **งบเป็นของแผนกไหนดูจาก owner [ยืนยัน]:** Manager เห็นและขอ Plan/Adjust งบที่มี owner เป็นแผนกที่ดูแล หรือเป็นคนในแผนกนั้น งบที่มี owner หลายแผนก ทุก Manager ที่เกี่ยวข้องทำได้ ส่วนงบที่ owner เป็น company อย่างเดียวไม่ขึ้นกับ Manager คนใด
- งบของ company อื่นที่แผนกเป็น owner ไม่นับเป็นงบของ Manager แผนกนั้น **[สมมติ]**
- Manager ขอ transfer ได้ผ่าน Project Request เท่านั้น และเฉพาะงบของแผนกตัวเองทั้งต้นทางและปลายทาง **[ยืนยัน]**
- Budget Owner และ Viewer ไม่เห็นเมนู Project Request **[สมมติ]**
- Marketing Manager กับ IT Manager ใน POC มีไว้สลับดู ของจริงใช้ role `Manager` ตัวเดียวกับ scope
- Approval ผูกกับ role ไม่ผูกกับคน **[ยืนยัน]** คนขอกับคน approve ต้องแยกกัน

## 6. Flows

### Process: PR → PO → GR

```text
Submit PR (จอง) ─► Manager approve ─► To order ─► Issue PO ─► Send ─► GR ─► Match ใน Settle ─► Close PO (คืนส่วนที่เหลือ)
```

- จองงบ**ต่อรายการใน PR [ยืนยัน]** ตอน submit ถ้ารายการใดจองไม่ได้ ไม่จองทั้งใบ **[สมมติ]** Provider ID คือ ID ของรายการ เช่น `PR-0403-1`
- Budget Owner สร้าง PR, Manager ของแผนกผู้ขอ approve, Procurement ทำ PO, ผู้ขอรับของ **[ยืนยัน]** Procurement รับแทนได้ **[สมมติ]**
- Reject PR คืนงบทั้งใบ **[ยืนยัน]** แก้ต่อไม่ได้ ต้องเปิดใบใหม่ **[สมมติ]**
- To order รวมหลาย PR หรือแยกเป็นหลาย PO ได้ **[ยืนยัน]** ใน PO เดียว vendor, company และ G/L source ต้องตรงกัน **[สมมติ]**
- PO ไม่เปลี่ยนยอดจอง ส่วนต่างคืนตอนปิด **[ยืนยัน]** ราคาสูงกว่า PR ออก PO ไม่ได้ ให้ยกเลิกรายการแล้วเปิด PR ใหม่ **[ยืนยัน]**
- ปิด PO ตอนรับของหรือ invoice ยังไม่ครบได้ แต่เตือนและต้องใส่เหตุผล **[ยืนยัน]**
- รายการคืนงบเมื่อไม่เหลือให้สั่ง และ PO ทุกใบที่มีรายการนั้นปิดหรือยกเลิกแล้ว
- PR ไม่มีช่อง project **[ยืนยัน]** Map ในหน้า PR และ PO หา project จาก budget ถ้าหลาย project ใช้งบเดียวกันจะแสดงทุก project พร้อมป้าย Shared budget **[ยืนยัน]**
- Map ครอบ item ของ PR เดียวกันด้วยกรอบพื้นสีอ่อน แยกตามงบ **[ยืนยัน]** เส้นประใช้กับสิ่งที่ยังไม่มีเท่านั้น
- Process เรียกได้แค่ `reserve_budget`, `release_reservation`, `set_reservation_ref` และ `reservation_state` ห้ามแตะ table ของ Budget ตรงๆ การจองที่มาจาก PR แก้หรือ release ที่อื่นไม่ได้ **[สมมติ]**
- รายละเอียดอยู่ใน `docs/superpowers/specs/2026-12-30-procure-app-design.md`

### Reserve และใช้เกินงบ

1. ยอดพอ: จองเต็มจำนวน สถานะ `HELD`
2. ยอดไม่พอ: จองเท่าที่มีทันที ส่วนเกินส่งให้ Approver สถานะ `PENDING_APPROVAL` **[ยืนยัน]**
3. Approver เลือก approve ให้เกิน, ขอให้ transfer มาก่อน หรือ reject (ต้องมีเหตุผล และคืนส่วนที่จองไว้)
4. Invoice จาก ERP เข้ามา บัญชีจับคู่กับ reservation: `CONSUME` ส่วนที่เหลือยังจองอยู่
5. ระบบต้นทางปิดคำขอ: `RELEASE` ส่วนที่เหลือ สถานะ `SETTLED`

ตัดงบตาม **budget year ของ reservation** ไม่ดู posting date **[ยืนยัน]**

**ข้อมูลจาก provider**

- เนื้อหาของเอกสาร เช่น PR เป็นเรื่องของ provider ระบบนี้รู้แค่ว่าขอ reserve เท่าไร **[ยืนยัน]**
- Provider ส่ง provider, provider ID, type, requester, budget, ปี, ยอด และ note (ไม่บังคับ) ไม่มีช่อง description **[ยืนยัน]**
- รายการ provider และ type คุมที่ app (`src/sources.js`) ไม่คุมที่ database **[ยืนยัน]**
- `provider + provider ID` ห้ามซ้ำ ส่งซ้ำด้วย budget, ปี และยอดเดิมต้องไม่จองซ้ำ ถ้าต่างไปให้ปฏิเสธ (`CONFLICT`) และใช้ update แทน **[สมมติ]**
- 1 provider ID ต่อ 1 การจอง ถ้าใช้หลาย budget หรือจองใหม่หลัง release ต้องใช้ ID ใหม่ **[สมมติ]**

**Invoice และการปิดคำขอ**

- ยอดจริงมาจาก ERP เป็น invoice เข้าหน้า Settle แล้ว Accounting จับคู่กับ `RSV-…` **[ยืนยัน]** 1 reservation มีได้หลาย invoice และ 1 invoice แบ่งไปหลาย reservation ได้ ยอดรวมต้องเท่า invoice **[ยืนยัน]**
- Accounting ไม่ต้องบอกว่าเป็นใบสุดท้าย ระบบต้นทางเป็นคนปิด เพราะรู้ว่า PO จบหรือยัง **[ยืนยัน]** ส่วนที่เหลืออยู่ใน Reserved จนกว่าจะปิด จึงไม่มียอด On hold แยก
- ของจริงต้องส่ง callback ให้ระบบต้นทางทุกครั้งที่ match หรือ undo พร้อม Used รวมและ Reserved ที่เหลือ **[สมมติ]** POC ยังไม่ส่ง ให้กด Close ใน Try a budget แทน ยกเว้นการจองที่มาจาก PR ซึ่งคืนตอนปิด PO
- ทุกยอดรวม VAT และยังไม่หัก WHT **[ยืนยัน]** ใช้กับ POC ไปก่อน
- Invoice กับ budget ต้องอยู่ company และ G/L source เดียวกัน ยอดเกินที่จองอยู่จับคู่ไม่ได้ **[สมมติ]**
- Undo match ได้โดยใส่เหตุผล Ledger เพิ่ม `CONSUME` ติดลบ ถ้าคำขอปิดแล้วจะเปิดใหม่และจองส่วนที่คืนไปกลับมา ถ้าเงินถูกใช้แล้วทำไม่ได้ **[สมมติ]**

**Update**

- Provider เปลี่ยนยอดที่จองไว้ได้ **[ยืนยัน]** โดยส่งยอดรวมใหม่กับ note ระบบจองเพิ่มหรือคืนเฉพาะส่วนต่าง ส่วนที่งบไม่พอรอ Approver
- ลดยอด: ลดส่วนที่รอ approve ก่อน แล้วจึงคืนเข้างบ
- ยอดรวมใหม่ต้องไม่ต่ำกว่าที่ invoice ใช้ไปแล้ว
- แก้ได้เฉพาะ `HELD` และ `PENDING_APPROVAL` ปีที่ `CLOSING` ลดได้อย่างเดียว **[สมมติ]**
- เพิ่มยอดได้เฉพาะตอนที่ requester ยังเป็น owner ของงบ ลดยอดหรือ release ได้เสมอ **[สมมติ]**
- เปลี่ยน budget, ปี หรือ requester ไม่ได้ ให้ release แล้วจองใหม่ **[สมมติ]**
- ถ้ายอดเปลี่ยนระหว่างที่ Approver เปิดดูอยู่ การ approve จะถูกปฏิเสธ (`STALE`) **[สมมติ]**

### สร้างและเปลี่ยนยอด

- Create budget ใส่ปีและยอดได้ทันที ไม่มีหน้า Allocation แยกแล้ว **[ยืนยัน]**
- Accounting เปลี่ยนยอดของ budget เดียวได้จากหน้า detail โดยไม่ผ่าน Approver **[สมมติ]**
- ยอดใหม่ต้องไม่ทำให้ Available ติดลบ

### Pool และ Split

- Accounting สร้าง Pool เพื่อกันเงินไว้ เช่น งบ project แล้ว Split เป็นงบจริงทีหลัง **[ยืนยัน]**
- Split ทำโดย Accounting และ**ไม่ต้องผ่าน Approver [ยืนยัน]** 1 ครั้งแตกได้หลายงบ และต้องสำเร็จทั้งชุด
- Split สร้างงบ Standard ใหม่ใน company เดียวกันเท่านั้น ย้ายไปงบที่มีอยู่แล้วใช้ Transfer
- Ledger ใช้ `TRANSFER_OUT` + `TRANSFER_IN` โดย ref เป็นเลข Split (`SPL-001`)
- ทำได้เฉพาะปีที่ `OPEN` และรวมกันไม่เกิน Available ของ Pool
- งบใหม่ใช้ owners และ attributes ของ Pool เป็นค่าเริ่มต้น แก้ owners ได้ตอน Split **[สมมติ]**
- Owner ของ Pool ใช้เงินไม่ได้ แต่กำหนดว่าใครเห็น Pool **[สมมติ]**
- ยอดปีก่อนใน Prepare next year และ Plan เป็นยอดหลัง Split จึงไม่นับซ้ำ **[สมมติ]**
- เงินที่งบได้จาก Split นับเป็นยอดตั้งต้นของงบนั้น ตอนเปลี่ยนยอดและ Adjust จึงแก้จากยอดนี้ได้ **[สมมติ]**
- ยังไม่มีการยกเลิก Split ถ้าแตกผิดให้ใช้ Transfer ย้ายกลับ

### Project Request (ขอ budget ทั้ง project ในใบเดียว)

```text
Manager ส่ง PRJ-001 ──► Approver approve (ยอดเงินยังไม่เปลี่ยน)
                          ├─► Plan      SUBMITTED         → Accounting
                          ├─► Adjust    SUBMITTED         → Accounting
                          └─► Transfer  PENDING_APPROVAL  → Approver
```

- **Approver** เป็นคน approve project แล้วระบบสร้างใบต่อให้ ยอดเปลี่ยนเมื่อใบเหล่านั้นถูก approve ตาม flow เดิม **[ยืนยัน]**
- 1 ใบต่อ 1 ปี **[ยืนยัน]**, 1 company และ 1 department **[สมมติ]**
- ใบเดียวมีรายการเดียว แต่ละแถวเลือก action **[ยืนยัน]:** New budget → Plan, Change amount → Adjust (หรือ Plan ถ้างบยังไม่มียอดตั้งต้นในปีนั้น), Transfer in → Transfer 1 ใบต่อแถว, Use as is → ไม่สร้างใบ
- Title และ description บังคับตอนส่ง ส่วน projection, cost และ margin เป็นข้อมูลประกอบ ไม่มีผลกับยอดหรือการเช็ก **[ยืนยัน]**
- Use as is ไม่ได้กันเงิน เกิน Available ได้แต่เตือน และเลือก Pool ไม่ได้ **[สมมติ]**
- ในใบเดียวกัน งบหนึ่งเป็นฝ่ายรับหรือฝ่ายให้เงินได้อย่างเดียว และยอดที่ให้รวมกันต้องไม่เกิน Available **[สมมติ]**
- Approve ทั้งใบหรือส่งกลับพร้อม comment เท่านั้น ไม่มี reject แบบปิดถาวร **[สมมติ]**
- เช็กซ้ำตอน approve ถ้ามี 1 รายการไม่ผ่าน จะไม่มีใบใดถูกสร้าง **[สมมติ]**
- ใบที่สร้างแล้วแก้ ส่งกลับ และส่งใหม่ได้ตามปกติ หน้า project แสดงยอดที่ขอคู่กับยอดล่าสุด และผลของใบไม่เปลี่ยนสถานะ project **[สมมติ]**
- สถานะและ version ใช้แบบเดียวกับ Plan และ Adjust โดย version เก็บหัวใบด้วย

### Plan budget (ขอหลายงบสำหรับปีหน้า)

- Manager สร้างคำขอหลาย budget ในใบเดียว → Accounting approve → ระบบสร้าง budget จริงและตั้งยอด **[ยืนยัน]**
- เริ่มจากงบปีก่อนได้: ยอดเดิม, ยอดที่ใช้จริง หรือ ±%
- งบใหม่ต้องมีเหตุผล คนขอเป็นคนเลือก type (Standard หรือ Pool) **[ยืนยัน]** Accounting เห็นแต่แก้ไม่ได้ ถ้าไม่เห็นด้วยให้ส่งกลับ **[สมมติ]**
- Cost type (OPEX/CAPEX) Accounting เป็นคนกำหนด **[ยืนยัน]** เลือกตอน approve พร้อม G/L account คนขอไม่เห็นช่องนี้ และไม่บังคับใส่ **[สมมติ]**
- งบใหม่ได้แผนกในคำขอเป็น owner

### Adjust budget (แก้กลางปี)

- Manager ขอเปลี่ยนหลาย budget พร้อมกัน → Accounting approve และ apply **[ยืนยัน]**
- เก็บเป็น**ผลต่าง** ถ้ายอดปัจจุบันเปลี่ยนระหว่างรอ ให้ใช้ผลต่างกับยอดล่าสุด **[สมมติ]**
- Budget ที่อยู่ในคำขอ `SUBMITTED` ของปีเดียวกันแล้ว แก้ในใบอื่นไม่ได้ **[สมมติ]**

### กติการ่วมของ Plan และ Adjust

- 1 ใบต่อ 1 company, 1 department และ 1 ปี
- สถานะ: `DRAFT → SUBMITTED → RETURNED → SUBMITTED … → APPROVED`
- **Version control [ยืนยัน]:** ทุกครั้งที่ส่งสร้าง version ใหม่ (v1, v2, …) version ที่ส่งแล้วห้ามแก้ เก็บผู้ส่ง เวลา ผลตัดสิน และ comment เทียบ 2 version ได้ และ restore กลับเป็น draft ได้
- Accounting approve บางรายการและปรับยอดได้ ถ้า reject รายการหรือส่งกลับต้องมี comment

### Transfer

- Accounting สร้าง หรือมาจาก Project Request ที่ approve แล้ว → Approver อนุมัติ → เงินจึงย้าย (`TRANSFER_OUT` + `TRANSFER_IN` ต้องสำเร็จพร้อมกัน)
- ทำได้เฉพาะปีที่ `OPEN`, ใน company เดียวกัน **[สมมติ: เสนอแล้ว ไม่มีการค้าน]** และต้นทางต้องมี Available พอ
- ข้าม G/L source ใน company เดียวกัน POC อนุญาตไว้ **[เปิด]**

### ปีงบ

| Status | Reserve ใหม่ | Actual ของ reservation เดิม |
|---|---|---|
| `OPEN` | ได้ | ได้ |
| `CLOSING` | ไม่ได้ | ได้ |
| `CLOSED` | ไม่ได้ | ไม่ได้ |

- Accounting เป็นคนสั่งปิดปี ก่อน `CLOSED` ต้อง release รายการค้าง หรือยืนยันว่าจะจัดการเอง
- ก่อนปิดปี ระบบเตือนถ้ามี invoice ที่ยังไม่จับคู่ แต่ไม่ block **[สมมติ]**
- ก่อนเปลี่ยนเป็น `CLOSING` ระบบเตือนถ้ามี Pool ที่ยังมียอดเหลือ แต่ไม่ block **[สมมติ]**
- "Prepare next year" ช่วยตั้งยอดปีถัดไปทั้งหมดในครั้งเดียว เลือก Continue, Skip หรือ End ต่อ budget

## 7. หน้าจอ

| หน้า | จุดสำคัญ |
|---|---|
| Purchase request (PR) | List, สร้าง (แต่ละแถวแสดงยอด / งบที่เหลือ และสรุปส่วนที่เกินงบก่อน Submit แต่ยังส่งได้), approve หรือ reject, ยกเลิกรายการ และ Map |
| Purchase order (PO) | Tab To order และ Orders, หน้า detail มี Send, Close, Cancel, ปุ่มจำลอง invoice จาก ERP (Accounting) และ Map |
| Goods receipt (GR) | PO ที่รอรับ และประวัติการรับ ทั้ง 3 หน้าแบ่งเป็น In progress กับ Finished และ tab Orders แสดงป้าย Needs your action ตาม role |
| Budget list | จัดกลุ่ม **Year → Company → G/L source → G/L account** เรียง G/L ตามเลขบัญชี ส่วน Pool อยู่กลุ่ม **Pools** ใต้ company |
| Budget Summary | ดูยอดย้อนหลังของปีงบที่เลือก: timeline ทีละวัน, list และ log ทุกประเภท อ่านอย่างเดียว ทุก role |
| Budget detail | Overview by year, Map (ที่มาของเงิน, เงินที่ย้ายออก และทุกคำขอของงบในปีนั้น แสดงเฉพาะที่มีผลแล้ว), Ledger, Reservations, Owners & attributes (Pool มี Budgets from this pool แทน Reservations) |
| Split | แตก Pool เป็นหลายงบ เปิดจากหน้า detail ของ Pool |
| Create / Edit budget | เลือก type, Company แล้วจึงเลือก source และ G/L account ของ company นั้น (Pool ไม่มี G/L) |
| Project Request | List, edit, review, view และ Versions หลัง approve มี Created requests ที่บอกสถานะของใบที่สร้าง ใบเหล่านั้นแสดงป้าย project |
| Plan budget, Adjust budget | List, edit, review, view และ Versions |
| History | แยก tab **Use** (1 แถวต่อ 1 คำขอ ยอดล่าสุด), **Log** (ทุก action) และ **Transfer** (รวม Split) Use และ Log filter ตาม provider กับ type ได้ |
| Transfer, Approval inbox, Fiscal year, Prepare next year, Attributes | ตาม flow ด้านบน |
| Settle | จับคู่ invoice จาก ERP กับ reservation และ Undo match Viewer อ่านได้อย่างเดียว |
| Try a budget | หน้าทดสอบ แทน consumer system และ ERP |

Profile และตัวสลับ role อยู่มุมขวาบน

### Budget Summary

- Timeline ยึด**ปีงบ** ไม่ใช่ปีปฏิทิน **[ยืนยัน]** เริ่ม 1 ม.ค. หรือวันที่มีรายการแรกถ้าเร็วกว่า ถึงวันนี้ ถ้าปี `CLOSED` จบที่ 31 ธ.ค. หรือรายการสุดท้าย
- ยอดเป็นยอด ณ สิ้นวันตามเวลาไทย คำนวณจาก ledger ถึงวันนั้น
- ชื่อ, owners, attributes, G/L account และสถานะปีงบเป็นค่าปัจจุบัน เพราะไม่มีประวัติ ส่วน pending แสดงเฉพาะวันสุดท้าย **[สมมติ]**
- แสดงเฉพาะ budget ที่มีรายการในปีนั้น **[สมมติ]**
- Timeline window (เลือก start และ end date เอง หรือ 90, 30, 7 วัน) ซูมเฉพาะ slider ยอด, log และ export ไม่เปลี่ยน
- Export Excel ได้ยอดทุกงบของวันที่เลือก และ log ถึงวันนั้น ถ้าเลือก budget อยู่ log มีเฉพาะงบนั้น

## 8. Code ใน repo นี้

```sh
bun install
bun run dev     # http://localhost:3000
bun run test    # database และ server test ในเครื่อง ไม่ใช้ Docker
bun run build   # output: .next/
bun run format  # prettier ทั้ง repo
```

Next.js (App Router) + React ใช้ bun (lockfile คือ `bun.lock`) JavaScript ล้วน ไม่มี state library, TypeScript หรือ lint

Format ด้วย prettier ตาม `.prettierrc.json` pre-commit hook (`.githooks/`) format file ที่ staged ให้ทุก commit เปิดใช้เองตอน `bun install` ส่วน `.md` และ `.sql` ไม่ถูก format

```text
Browser ──► Server Action ──► Postgres function ──► tables
   ◄── snapshot ใหม่หลังทุก action ─────────────────┘
```

- มี route เดียวคือ `/` server โหลด snapshot ทุก request แล้วส่งให้ `BudgetApp.jsx` ซึ่งเป็น client component การเปลี่ยนหน้าใช้ state ไม่ใช่ URL
- **Browser ห้ามต่อ database ตรง** ทุก table เปิด RLS โดยไม่มี policy และ secret key อยู่ที่ server เท่านั้น
- ไม่ตั้ง `SUPABASE_URL` และ `SUPABASE_SECRET_KEY` ตอน `bun run dev` จะใช้ Postgres ในเครื่องที่ `.pglite/`
- แก้ rule ที่ database function ก่อน แล้วค่อยแก้หน้าจอ รายละเอียดอยู่ใน `docs/db-contract.md`
- Migration ที่ push ขึ้น Supabase แล้วห้ามแก้ ให้เพิ่ม file ใหม่

| ไฟล์ | หน้าที่ |
|---|---|
| `src/app/layout.jsx`, `src/app/page.jsx` | จุดเริ่มของ Next.js: metadata, font และหน้าเดียวของ app |
| `supabase/migrations/` | table, business rule และข้อมูลตัวอย่าง |
| `src/server/` | ต่อ database และ Server Action (`functions.js` คือรายชื่อ function ที่เรียกได้) |
| `src/sources.js` | รายการ provider และ type ที่ใช้ได้ เช็กที่ server ก่อนเรียก database |
| `src/snapshot.js` | รวมข้อมูลใหม่จาก server กับ draft ที่กำลังพิมพ์ |
| `src/split.js`, `src/SplitPool.jsx` | การเช็กและยอดของ Pool กับหน้า Split |
| `src/Settle.jsx` | หน้า Settle และฟอร์มจำลอง invoice จาก ERP |
| `src/match.js` | การแบ่ง invoice ไปหลาย reservation |
| `src/process.js`, `src/processView.js`, `src/Process.jsx` | PR, PO, GR และ Map: การคำนวณ, view model และหน้าจอ |
| `src/chart.js`, `src/Chart.jsx` | canvas ของ Map: จัดตำแหน่งการ์ด, ลาก, ซูม และพับกิ่ง |
| `src/project.js`, `src/ProjectRequest.jsx` | การเช็กและยอดของ Project Request กับหน้าจอ |
| `src/replay.js` | ช่วงวันและการตัด ledger ตามวันของ Budget Summary |
| `src/export.js` | สร้าง file Excel ของ Budget Summary |
| `src/Summary.jsx`, `src/BudgetTable.jsx` | หน้า Budget Summary และตารางที่ใช้ร่วมกับ Budget list |
| `src/BudgetApp.jsx` | state ของหน้าจอ, view model และการเช็กเบื้องต้นก่อนส่ง |
| `src/View.jsx` | JSX ของทุกหน้า รับค่าและ handler ผ่าน prop `v` |
| `src/styles.css` | class ที่ใช้ร่วมกัน ส่วน style อื่นเป็น inline |

วิธีอ่าน `BudgetApp.jsx`:

- `bal(budgetId, year, entries?)` คำนวณยอดที่แสดงจาก ledger ส่วน database ใช้ `budget_balance()` ซึ่งเป็นตัวตัดสิน
- `act(fn, args, after, failed)` เรียก database function และ `touch()` / `flush()` บันทึก draft ของ Plan, Adjust และ Project Request อัตโนมัติ
- `renderVals()` ยาวมาก สร้าง view model ให้ `View` แบ่งด้วย comment เช่น `/* transfer */`
- Object หลักใน `v`: `pl` Plan, `ad` Adjust, `vc` Versions, `hi` History, `su` Budget Summary, `us` Try a budget, `st` Settle, `pr` Prepare, `at` Attributes, `dr` Approval drawer, `tf` Transfer, `fx` Fiscal, `sp` Split, `pq` Project Request, `pc` PR, PO และ GR
- เวลาของรายการใหม่มาจาก database แต่ยังมีเลขปี 2026/2027 hard-code อยู่หลายจุด

ข้อจำกัดที่**ห้ามยกไป production**:

- Role มาจาก "View as" ที่ browser ส่งมา database เช็กสิทธิ์ตาม role นั้นแต่พิสูจน์ไม่ได้ว่าเป็นใคร ของจริงต้องมี sign-in
- Snapshot ส่งข้อมูลทั้งหมดให้ทุก role แล้วค่อยกรองที่หน้าจอ ของจริงต้องกรองที่ server
- หน้าจอยังอ้าง department ด้วย string เช่น `"MKT, Company A"` ส่วน database ใช้ ID แล้ว
- ช่องจำนวนเงินรับเฉพาะเลขเต็ม พิมพ์ `100.50` จะกลายเป็น `10,050`
- ไฟล์ใหญ่และรวมทุกหน้าไว้ด้วยกัน ใช้เป็น reference ของพฤติกรรม ไม่ใช่ของโครงสร้าง code

## 9. สิ่งที่เปลี่ยนไปจาก grooming doc เดิม

| Doc เดิม | ปัจจุบัน |
|---|---|
| ERP คือ D365BC อย่างเดียว | มี D365BC และ Peak |
| Mapping ไป G/L groom แยก | เลือก G/L account ตอนสร้าง budget หรือสร้างเป็น Pool แล้วเลือกตอน Split |
| อ้างอิงด้วยรหัสแบบ `MKT-TRAVEL` | ใช้ uid กับชื่อ ไม่มี code |
| Owner คือเจ้าของ budget | Owner คือผู้ใช้งบได้ |
| Attribute `department` และ `project` | ตัดออก แผนกดูจาก owner |
| มีหน้า Allocation | ตัดออก ใส่ยอดตอนสร้าง |
| ไม่มี Company | Company เป็น main data |
| Budget Owner ขอ transfer ได้ | POC ให้เฉพาะ Accounting **[เปิด]** ว่าจะให้ Owner ขอด้วยไหม |
| ไม่มี Plan / Adjust | มี พร้อม version control |
| ไม่มีคำขอระดับ project | มี Project Request ที่สร้าง Plan, Adjust และ Transfer ให้ |
| ต้องรองรับ multi-currency | งบทุก company เป็น THB แต่รายการใช้จ่ายสกุลอื่นยัง **[เปิด]** |

ที่ยังใช้ตาม doc เดิม: reservation อยู่ใน Budget Service อย่างเดียว ไม่ส่ง commitment ไป ERP, ERP เป็น final source สำหรับ audit, ปล่อย domain event ให้ adapter (แนะนำ outbox pattern), คำขอตั้งต้นจากระบบต้นทางให้ manager ของผู้ขอ approve

## 10. คำถามที่ยังเปิด

ควรได้คำตอบก่อนทำ API:

1. Actual สูงกว่ายอดที่จอง: หักตามจริงเลย หรือต้อง approve ส่วนเกินก่อน? POC block ไว้
2. D365BC และ Peak ส่ง invoice ออกมาได้ครบตาม `receive_invoice` ไหม ส่งตอนบันทึกหรือตอนจ่าย และเก็บ `RSV-…` ได้ไหม? ตอนนี้บัญชีจับคู่เอง
3. ยอดใน Plan และ Adjust จบที่ Accounting หรือต้องผ่าน Approver อีกชั้น?
4. รายการใช้จ่ายสกุลอื่นใช้ rate วันจองหรือวัน settle และส่วนต่าง FX ตัดงบไหม?
5. Approval matrix ตามยอดเงินเป็นอย่างไร? ตอนนี้ mock
6. งบใช้ยอดรวม VAT ทุก company ได้ไหม? ถ้าขอคืน VAT ได้ ยอดงบอาจไม่ตรงกับ G/L
7. Credit note หรือ invoice ที่ถูกยกเลิกหลังจับคู่แล้วทำอย่างไร? POC ให้ Undo match เอง

ตัดสินทีหลังได้:

8. Transfer ข้าม G/L source ได้ไหม และ Budget Owner ขอ transfer เองได้ไหม?
9. ปีใหม่เปิดให้จองทันทีที่ตั้งยอด หรือเริ่ม 1 มกราคม? POC เปิดทันที
10. Plan ใช้แทน Prepare next year ได้เลยไหม หรือเก็บไว้ทั้งคู่?
11. ต้อง sync ยอดงบไป G/L Budget ใน ERP ไหม?
12. Manager ถอนคำขอที่ส่งแล้วได้ไหม? POC ยังไม่มี
13. History ต้องมี tab สำหรับการเปลี่ยนยอดและแก้ข้อมูล budget ไหม?
14. Release ในปีที่ `CLOSED` ได้ไหม? POC ยังทำได้ แต่ตารางปีงบไม่ได้พูดถึง
15. Invoice ที่มาหลังปิด PO แล้วทำอย่างไร? ตอนนี้จับคู่ไม่ได้
16. ผู้ขอถอน PR เองได้ไหม และต้อง approve PR ตามระดับยอดเงินไหม?
17. Vendor มาจากระบบไหน? ตอนนี้เป็นรายการใน `src/process.js`

## 11. ถ้าจะเริ่มทำของจริง

1. เริ่มจาก ledger แบบ append-only และ test ของสูตรยอด ห้าม update หรือ delete entry
2. Reserve ต้อง **atomic** กันสองระบบจองงบเดียวกันพร้อมกัน
3. Consumer API ต้องมี idempotency key
4. เก็บเงินเป็น decimal หรือ minor unit ห้ามใช้ float
5. บังคับสิทธิ์และ scope ที่ server ทุก query
6. เก็บ audit ว่าใครทำ เมื่อไร และเหตุผล ทั้งการตัดสินใจและการแก้ข้อมูล budget
7. ทำทีละส่วน: ledger + budget → reserve/settle/release → approval + transfer → Plan/Adjust → adapter ของ D365BC และ Peak

Phase 2 ตาม doc เดิม: ค้น reservation ข้าม budget, reconciliation report, BudgetGroup สำหรับ report และหน้า Settings

## 12. Checklist เมื่อแก้ POC

- `bun run test` และ `bun run build` ผ่าน และไม่มี error ใน console
- ถ้าแก้ database function ให้แก้ `docs/db-contract.md` และ test ด้วย
- ลองสลับอย่างน้อย Accounting, Marketing Manager, IT Manager, Approver และ Procurement
- Marketing Manager เห็น MKT ของ Company A และ B ส่วน IT Manager เห็นเฉพาะ IT ของ Company A
- ยอดใน list, detail และ ledger ตรงกัน
- ถ้า rule เปลี่ยน ให้แก้ไฟล์นี้ด้วย
