# Pool budget: design

สถานะ: approve แล้ว (2026-12-28) ยังไม่มีการแก้ code

ป้ายกำกับ: **[ยืนยัน]** เจ้าของงานตัดสินใจแล้ว / **[เสนอ]** ผู้ออกแบบเลือกให้ แก้ได้ตอน review

## 1. ปัญหา

ตอนนี้ทุก budget ต้องมี G/L account ตั้งแต่สร้าง แต่งานจริงบางก้อน เช่น งบ project รู้แค่ยอดรวม ยังไม่รู้ว่าจะแบ่งเป็นค่าอะไรบ้าง จึงต้องกันเงินไว้ก่อน แล้วค่อยแตกเป็นงบจริงที่มี G/L ทีหลัง

**เป้าหมาย**

- กันเงินก้อนไว้ได้โดยไม่ต้องใส่ G/L
- เงินก้อนนี้ถูกใช้ไม่ได้จนกว่าจะแตกเป็นงบจริง
- ยอดรวมไม่นับซ้ำ และดูย้อนได้ว่างบไหนมาจากก้อนไหน

**ไม่ทำในรอบนี้**

- จองเงินจาก Pool แล้วระบุ G/L ทีหลัง
- Pool ซ้อน Pool
- เปลี่ยน type ของ budget
- ให้ Manager ทำ Split เอง
- ยกเลิก Split (ถ้าแตกผิด ใช้ Transfer ย้ายเงินกลับ)

## 2. แนวทางที่พิจารณา

| แนวทาง | ข้อดี | ข้อเสีย |
|---|---|---|
| A. ให้ช่อง G/L ว่างได้ | แก้น้อย | ช่องว่างแปลได้ทั้ง "ลืมใส่" และ "ตั้งใจ" และ 1 budget มี G/L เดียว จึงแตกหลาย G/L ไม่ได้ |
| **B. เพิ่ม type `Pool` และ Split** | กติกาชัด งบปกติยังบังคับ G/L และทุกการใช้จ่ายมี G/L เสมอ | มี type และหน้าจอเพิ่ม |
| C. ใช้ G/L หลอก เช่น "ยังไม่ระบุ" | แทบไม่ต้องแก้ | G/L มาจาก ERP ไม่ควรสร้างเอง และเสี่ยงที่ actual จะลงบัญชีหลอก |

เลือก **B [ยืนยัน]**

## 3. กติกา

### Type

| | Standard | Pool |
|---|---|---|
| G/L account | ต้องมี | ไม่มี |
| Reserve | ได้ | ไม่ได้ **[ยืนยัน]** |
| Split | ไม่ได้ | ได้ |
| Company, owner, ปี, ยอด | ต้องใส่ | ต้องใส่ |
| Attributes | ใส่หรือไม่ก็ได้ | ใส่หรือไม่ก็ได้ |
| เปลี่ยนยอด, Adjust, Transfer เข้าและออก | ได้ | ได้ |

- ชื่อ `Pool` **[เสนอ]** ไม่ใช้คำว่า Reserve เพราะระบบใช้คำนี้กับการจองเงินอยู่แล้ว
- เลือก type ตอนสร้าง แล้วเปลี่ยนไม่ได้ **[เสนอ]** ถ้าทั้งก้อนใช้ G/L เดียว ให้ Split 100% เป็น 1 งบ
- Budget เดิมทั้งหมดเป็น Standard
- ชื่อห้ามซ้ำใน company เดียวกัน นับรวมทั้งสอง type ตามกติกาเดิม
- Owner ของ Pool ใช้เงินไม่ได้ แต่ใช้กำหนดว่าใครเห็น Pool และเป็นค่าเริ่มต้นของงบที่แตกออกมา **[เสนอ]**
- Pool ไม่แสดงให้เลือกตอนขอใช้งบ และ database ต้องปฏิเสธการจองด้วย
- ชื่อและ company ของ Pool lock หลัง Split ครั้งแรก **[เสนอ]** เทียบกับงบ Standard ที่ lock เมื่อถูกจองครั้งแรก

### Split

- เฉพาะ Accounting และ**ไม่ต้องผ่าน Approver [ยืนยัน]**
- ปลายทางเป็นงบ Standard ที่สร้างใหม่เท่านั้น ย้ายไปงบที่มีอยู่แล้วใช้ Transfer ซึ่งต้อง approve
- 1 ครั้งแตกได้หลายงบ และทำซ้ำได้จนกว่ายอดจะหมด
- แต่ละงบต้องมีชื่อ, G/L account, owner อย่างน้อย 1 ราย และยอดมากกว่า 0
- Owners และ attributes ตั้งต้นจาก Pool แก้ owners ได้ในหน้า Split ส่วน attributes แก้ทีหลังที่หน้า Edit **[เสนอ]**
- งบใหม่อยู่ company เดียวกับ Pool
- ยอดรวมต้องไม่เกิน Available ของ Pool ในปีนั้น
- ทำได้เฉพาะปีที่ `OPEN` เหมือน Transfer
- ต้องสำเร็จทั้งชุดหรือไม่เกิดอะไรเลย
- หมายเหตุใส่หรือไม่ก็ได้ **[เสนอ]**

### ยอดเงิน

Split ลง ledger ด้วย type เดิม โดยใช้เลข Split เป็น ref:

```text
Pool "Project X"    ALLOCATE      1,000,000   FY2026
Pool "Project X"    TRANSFER_OUT    300,000   SPL-001
Transport           TRANSFER_IN     300,000   SPL-001
Pool "Project X"    TRANSFER_OUT    250,000   SPL-001
Advertising         TRANSFER_IN     250,000   SPL-001
```

สูตรยอดเดิมใช้ได้โดยไม่ต้องแก้ Pool เหลือ Amount 450,000 และยอดรวมยังเป็น 1,000,000

### ปีงบ

- ยอดที่เหลือใน Pool ไม่ยกไปปีหน้า ตามกติกาเดิม
- ก่อนเปลี่ยนเป็น `CLOSING` แสดงรายการ Pool ที่ยังมียอดเหลือ เพราะหลังจากนั้น Split ไม่ได้แล้ว เป็นคำเตือน ไม่ block **[เสนอ]**
- Prepare next year ใช้กับ Pool ได้เหมือนงบอื่น

### Plan budget และ Adjust budget

- คนขอเลือก type ของงบใหม่ใน Plan ค่าเริ่มต้นคือ Standard ถ้าเป็น Pool ตอน approve ไม่ต้องเลือก G/L ส่วน cost type Accounting เลือกตอน approve **[ยืนยัน]**
- Manager ยังไม่เห็นช่อง type ให้เขียนไว้ในเหตุผลแทน **[เสนอ]**
- Adjust ใช้กับ Pool ได้ แต่ลดต่ำกว่ายอดที่ Split ไปแล้วไม่ได้

## 4. หน้าจอ

ข้อความใน UI เป็นภาษาอังกฤษ

**Create budget:** เลือก type ก่อน ถ้าเลือก Pool ช่อง G/L source และ G/L account จะหายไป

```text
Type   (•) Standard   Ready to spend. Needs a G/L account.
       ( ) Pool       Set money aside. Split it into budgets before anyone can spend.
```

**Budget list และ Budget Summary:** กลุ่ม `Pools (no G/L account)` อยู่ใต้ company ก่อนกลุ่ม G/L source เมื่อ filter ตาม G/L source จะไม่แสดง Pool

**Pool detail:** ป้าย `Pool`, ปุ่ม `Split`, ยอดตั้งต้น ยอดที่แตกแล้ว ยอดที่เหลือ และรายการงบที่แตกออกไป ไม่มี tab Reservations งบที่มาจาก Split แสดง `Split from Project X`

**Split:**

```text
Split Project X, 2026                        Available 1,000,000

Budget name     G/L source   G/L account      Owners            Amount
Transport       D365BC       10200 Travel     MKT, Company A    300,000
Advertising     D365BC       10100 Marketing  MKT, Company A    250,000
+ Add budget
                                     Total 550,000   Left 450,000
Note (optional)
                                               [Cancel]  [Split]
```

**History:** Split อยู่ใน tab Transfer โดยมีป้าย `Split` แยกจาก Transfer

**Excel export:** เพิ่ม column `Type` และช่อง G/L ของ Pool ว่าง

## 5. ผลกับ code

- Migration ใหม่ `supabase/migrations/0007_pool_budgets.sql` ไม่แก้ file เดิม
- `budgets.type` เป็น `STANDARD` หรือ `POOL` พร้อม constraint ว่า Pool ต้องไม่มี G/L และ Standard ต้องมี
- Table `budget_splits` เก็บเลข, Pool, ปี, หมายเหตุ, ผู้ทำ และเวลา ส่วน `budget_split_lines` เก็บว่า Split นั้นสร้างงบใดและยอดเท่าไร
- Function ใหม่ `split_pool` lock ปีและ Pool ก่อนเช็กยอด เพื่อกัน Split สองครั้งพร้อมกันแล้วเกินยอด
- `create_budget` รับ type เพิ่มเป็น parameter สุดท้ายที่มีค่าเริ่มต้น `STANDARD` เพื่อให้ app version เดิมยังทำงานได้ระหว่าง migrate กับ deploy
- Function ที่ต้องแก้: `core_save_details`, `update_budget`, `reserve_budget`, `set_budget_amount` (ข้อความเมื่อยอดต่ำเกินไป), `approve_plan`, `get_snapshot`, `reset_sample_data`
- `get_snapshot` และ `update_budget` ใช้ inner join กับ G/L account ต้องเปลี่ยน ไม่อย่างนั้น Pool จะหายไป
- เพิ่ม Pool ตัวอย่าง 1 ก้อนที่ Split ไปแล้วบางส่วน
- แก้ `docs/db-contract.md` และ `CLAUDE.md` ในข้อที่บอกว่าทุก budget มี G/L, การเลือก G/L ตอนสร้าง, การจัดกลุ่ม list และ History

## 6. Test ที่ต้องมี

- สร้าง Pool โดยไม่มี G/L ได้ แต่สร้าง Standard โดยไม่มี G/L ไม่ได้
- จองจาก Pool ไม่ได้ แม้คนขอเป็น owner
- Split หลายงบแล้วยอดของ Pool, งบใหม่ และยอดรวมถูกต้อง
- Split เกิน Available, ปีไม่ `OPEN`, ชื่อซ้ำ หรือ G/L ของ company อื่น ต้องไม่ผ่านและไม่มีอะไรเปลี่ยน
- Role อื่นนอกจาก Accounting ทำ Split ไม่ได้
- จองจากงบที่เพิ่งแตกออกมาได้
- ลดยอด Pool ต่ำกว่าที่ Split ไปแล้วไม่ได้
- ขอ Plan โดยเลือกงบใหม่เป็น Pool แล้ว approve ได้
- Pool แสดงใน list, Summary และ export และยอดรวมตรงกับ ledger
- `bun run test` และ `bun run build` ผ่าน และลองสลับ role ตาม checklist ใน `CLAUDE.md`
