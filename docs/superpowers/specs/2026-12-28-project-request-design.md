# Project Request: design

สถานะ: approve แล้ว (2026-12-28) ยังไม่มีการแก้ code

ป้ายกำกับ: **[ยืนยัน]** เจ้าของงานตัดสินใจแล้ว / **[เสนอ]** ผู้ออกแบบเลือกให้ แก้ได้ตอน review

## 1. ปัญหา

ตอนนี้ Manager ขอเงินได้ทีละแบบ คือ Plan หรือ Adjust และขอ transfer เองไม่ได้ ถ้า project หนึ่งต้องใช้หลายแบบ คำขอจะกระจายอยู่หลายใบ ไม่มีที่ไหนบอกว่าทั้งหมดเป็นของ project เดียวกัน ทำไปทำไม และใช้เงินรวมเท่าไร

**เป้าหมาย**

- Manager ขอ budget ทั้ง project ได้ในใบเดียว พร้อมเหตุผล
- Approver ตัดสินได้จากหน้าเดียวว่า project ใช้เงินเท่าไร จากงบไหน
- เมื่อ approve แล้ว ระบบสร้างใบ Plan, Adjust และ Transfer ให้ โดยไม่ต้องกรอกซ้ำ
- ดูย้อนได้ว่าใบไหนมาจาก project ไหน และถึงขั้นไหนแล้ว

**ไม่ทำในรอบนี้**

- วิเคราะห์กำไรหรือติดตามรายได้จริงของ project
- Project ที่รวมหลายปี หลายแผนก หรือหลาย company ในใบเดียว
- กันเงินหรือจองเงินให้ project
- ดูยอดใช้จริงแยกตาม project
- เพิ่ม attribute `project` กลับมา

## 2. แนวทางที่พิจารณา

| แนวทาง | ข้อดี | ข้อเสีย |
|---|---|---|
| **1. ใบเดียว รายการเดียว** แต่ละแถวเลือก action แล้วระบบแยกใบตอน approve | เห็นงบทั้ง project ในหน้าเดียว และ version เป็นชุดเดียว | ต้องทำหน้าและ table ใหม่ |
| 2. ใบปะหน้าที่ link ไปใบที่ Manager สร้างเอง | ใช้หน้า Plan และ Adjust เดิม | กรอกหลายหน้า, version แยกกัน และต้องมี Transfer แบบ draft |
| 3. เพิ่มช่อง project ใน Plan budget | งานน้อยที่สุด | ไม่มี transfer, Accounting เป็นคน approve และไม่ใช่เมนูแยก |

เลือก **แนวทาง 1 [ยืนยัน]**

## 3. กติกา

### Flow

```text
Manager ส่ง Project Request (PRJ-001)
        │ Approver approve (ยอดเงินยังไม่เปลี่ยน)
        ├─► Plan      SUBMITTED         → Accounting approve + เลือก G/L
        ├─► Adjust    SUBMITTED         → Accounting approve
        └─► Transfer  PENDING_APPROVAL  → Approver approve
```

- **Approver เป็นคน approve project [ยืนยัน]**
- **Approve แล้วระบบสร้างใบต่อ [ยืนยัน]** ยอดเปลี่ยนเมื่อใบเหล่านั้นถูก approve ตาม flow เดิม
- 1 ใบต่อ **1 ปี [ยืนยัน]**, 1 company และ 1 แผนก **[เสนอ]**
- ปีที่เลือกได้คือปีที่ `OPEN` หรือปีใหม่ถัดจากปีล่าสุดในระบบ เหมือน Plan
- สถานะ: `DRAFT → SUBMITTED → RETURNED → SUBMITTED … → APPROVED` ลบได้เฉพาะ `DRAFT`
- ทุกครั้งที่ส่งสร้าง version ใหม่ เก็บทั้งหัวใบและรายการ เทียบและ restore ได้เหมือน Plan
- Approver approve ทั้งใบหรือส่งกลับพร้อม comment **[เสนอ]** ไม่มีการ approve บางรายการหรือแก้ยอด เพราะ Accounting ทำได้อยู่แล้วในใบ Plan และ Adjust
- ยังไม่มีสถานะ reject แบบปิดถาวร ถ้าไม่เอา project ให้ส่งกลับพร้อมเหตุผล เหมือน Plan และ Adjust **[เสนอ]**

### หัวใบ

| ช่อง | บังคับตอนส่ง | หมายเหตุ |
|---|---|---|
| Title | ใช่ | ไม่เกิน 200 ตัวอักษร ซ้ำกันได้ |
| Description | ใช่ | เหตุผลของ project ไม่เกิน 4,000 ตัวอักษร |
| Company, Year | ใช่ | เลือกตอนสร้าง แล้วเปลี่ยนไม่ได้ |
| Start date, End date | ไม่ | ข้อมูลประกอบ ข้ามปีงบได้ End ต้องไม่ก่อน Start |
| Projection | ไม่ | รายได้ที่คาดไว้ ไม่ติดลบ **[เสนอ]** |
| Cost | ไม่ | ต้นทุนรวมที่คาดไว้ ไม่ติดลบ และไม่ต้องเท่ากับยอดงบที่ขอ **[เสนอ]** |
| Margin | คำนวณ | Projection − Cost แสดงเมื่อใส่ครบทั้งสองช่อง ไม่เก็บใน database |

Projection, cost และ margin เป็นข้อมูลประกอบ ไม่มีผลกับยอดงบ การเช็ก หรือการ approve **[ยืนยัน]**

### รายการ

ต้องมีอย่างน้อย 1 รายการ แต่ละแถวเลือก action:

| Action | ใส่อะไร | สร้างใบ |
|---|---|---|
| New budget | ชื่อ, type (Standard หรือ Pool), category (ไม่บังคับ), ยอด | Plan |
| Change amount | งบเดิม, ผลต่าง (+ หรือ −) | Adjust หรือ Plan ถ้างบนั้นยังไม่มียอดตั้งต้นในปีนั้น |
| Transfer in | งบต้นทาง, งบปลายทาง, ยอด | Transfer 1 ใบต่อ 1 แถว |
| Use as is | งบเดิม, ยอดที่จะใช้ | ไม่สร้าง |

- ทุกแถวมีช่อง note ไม่บังคับ
- **Transfer ใช้ได้เฉพาะงบของแผนกตัวเอง ทั้งต้นทางและปลายทาง [ยืนยัน]** งบเดิมใน action อื่นใช้กติกาเดียวกัน คือ `budget_in_department()`
- Transfer ไปหางบใหม่ในใบเดียวกันไม่ได้ เพราะงบนั้นยังไม่ถูกสร้าง ให้ขอเป็นยอดตั้งต้นแทน
- งบหนึ่งมี Change amount และ Use as is ได้อย่างละ 1 แถว และคู่ transfer ต้นทางกับปลายทางเดียวกันใส่ได้ครั้งเดียว
- ในใบเดียวกัน งบหนึ่งเป็นฝ่ายรับเงิน (เพิ่มยอด, รับ transfer) หรือฝ่ายให้เงิน (ลดยอด, ต้นทาง transfer) อย่างใดอย่างหนึ่ง เพื่อไม่ให้ยอดรวมนับซ้ำ **[เสนอ]**
- Use as is เป็นการบอกว่าจะใช้ ไม่ได้กันเงิน ถ้ายอดเกิน Available ให้เตือนแต่ไม่ block เลือก Pool ไม่ได้เพราะใช้เงินจาก Pool โดยตรงไม่ได้ **[เสนอ]**
- ปีที่ยังไม่มีในระบบใช้ได้เฉพาะ New budget และ Change amount ที่เพิ่มยอด

### ยอดสรุป

| ยอด | คำนวณจาก |
|---|---|
| New money | New budget + Change amount ที่เพิ่ม |
| Moved | Transfer in |
| Already in budget | Use as is |
| **Project uses** | รวม 3 ยอดข้างบน |
| Reduced | Change amount ที่ลด แสดงแยก ไม่หักจาก Project uses และแสดงเมื่อมีเท่านั้น |

### การเช็ก

Draft บันทึกแบบไม่ครบได้ การเช็กทั้งหมดทำตอนส่ง และทำซ้ำตอน approve เพราะข้อมูลอาจเปลี่ยนระหว่างรอ:

- ปีต้อง `OPEN` หรือเป็นปีใหม่ถัดไป และงบต้องยังไม่สิ้นสุดก่อนปีนั้น
- ชื่องบใหม่ไม่ซ้ำใน company และไม่ซ้ำกันเองในใบ
- งบที่ให้เงิน: ยอดที่ลดรวมกับ transfer ออกทุกแถว ต้องไม่เกิน Available
- งบใน New budget และ Change amount ต้องไม่อยู่ใน Plan หรือ Adjust ของปีเดียวกันที่รอ approve อยู่ ตามกติกาเดิมของแต่ละใบ

ถ้าเช็กไม่ผ่านตอน approve จะไม่มีอะไรเปลี่ยนเลย: project ยังเป็น `SUBMITTED` ไม่มีใบใดถูกสร้าง และข้อความบอกว่าติดที่งบหรือใบไหน **[เสนอ]** ถ้า version ไม่ใช่ version ล่าสุด ให้ปฏิเสธด้วย `STALE`

### ใบที่สร้างต่อ

- ผู้ขอของทุกใบคือ Manager ที่ส่ง project และเวลาส่งคือเวลาที่ approve project
- เหตุผลในใบใช้ `PRJ-001: Title` และต่อด้วย note ของแถวถ้ามี
- Adjust เก็บเป็นผลต่างจากยอด ณ เวลาที่ approve project แล้วใช้กติกาเดิมต่อ
- หลังสร้างแล้ว ใบเหล่านี้ทำงานเหมือนใบปกติทุกอย่าง ส่งกลับ แก้ และส่งใหม่ได้ที่หน้าเดิม **[เสนอ]**
- ถ้าใบถูกส่งกลับ Manager แก้ยอดให้ต่างจาก project ได้ โดย Accounting เป็นคนตรวจ หน้า project แสดงยอดที่ขอไว้คู่กับยอดปัจจุบันของใบ จึงเห็นความต่าง **[เสนอ]**
- Transfer ที่ถูก reject จบที่ใบนั้น ถ้ายังต้องการให้เปิด project ใหม่ หรือให้ Accounting สร้าง transfer
- ผลของใบเหล่านี้ไม่เปลี่ยนสถานะของ project

### สิทธิ์

| Role | ทำได้ |
|---|---|
| Manager | สร้าง แก้ ส่ง และดู project ของแผนกที่ดูแล |
| Approver | ดูทุกใบที่ส่งแล้ว, approve, ส่งกลับ |
| Accounting | อ่านอย่างเดียว เฉพาะใบที่ส่งแล้ว เพื่อดูเหตุผลก่อน approve Plan และ Adjust **[เสนอ]** |
| Budget Owner, Viewer | ไม่เห็นเมนู เหมือน Plan และ Adjust ตอนนี้ **[เสนอ]** |

## 4. หน้าจอ

ข้อความใน UI เป็นภาษาอังกฤษ เมนู **Project Request** อยู่ก่อน Plan budget ตัวเลขข้างเมนูของ Manager คือจำนวนใบที่ถูกส่งกลับ

**List:** ID, title, company, department, year, Project uses, status, วันที่ส่ง และปุ่ม New project request (เฉพาะ Manager)

**Edit:** บันทึก draft อัตโนมัติเหมือน Plan

```text
Project Request PRJ-001 · Company A · MKT · 2026                    DRAFT

Title        [ Songkran campaign                         ]
Description  [ Why this project, what it delivers…       ]
Start date   [ 1 Mar 2026 ]   End date [ 30 Jun 2026 ]
Projection   [ 3,000,000 ]    Cost     [ 2,000,000 ]    Margin 1,000,000

Action          Budget                    From        Amount     Creates
New budget      Event 2026 · Standard     –         +500,000     Plan
Change amount   Online ads                –         +200,000     Adjust
Transfer in     Travel                    Training  +100,000     Transfer
Use as is       Agency fee                –          150,000     –
+ Add budget

New money 700,000 · Moved 100,000 · Already in budget 150,000
Project uses 950,000
                                   [Delete draft]  [Submit for approval]
```

**Review (Approver):** หัวใบ รายการ และยอดสรุปแบบอ่านอย่างเดียว แต่ละแถวแสดง Amount และ Available ปัจจุบันของงบ พร้อมช่อง comment, `Return` และ `Approve` เปิดได้จากเมนูนี้และจาก **Approval inbox** ซึ่งเพิ่มประเภท Project และนับรวมในตัวเลขข้างเมนู

**หลัง approve:** เพิ่มส่วน `Created requests`

```text
Request   Type      Status             Requested   Now
PLN-004   Plan      Approved             500,000   450,000
ADJ-003   Adjust    Submitted            200,000   200,000
TRF-012   Transfer  Pending approval     100,000   100,000
```

- `Requested` คือยอดตาม project และ `Now` คือยอดล่าสุดของใบ หรือยอดที่ approve แล้ว Transfer ที่ถูก reject แสดง 0
- เปิดดูรายการข้างในได้จากหน้านี้ ส่วนเลขใบเป็น link เฉพาะ role ที่เปิดหน้านั้นได้

**หน้าอื่น:** Plan, Adjust, Transfer และรายการ transfer ใน History กับ Approval inbox แสดงป้าย `PRJ-001 Songkran campaign` Manager, Approver และ Accounting กดไปหน้า project ได้

**Versions:** ใช้หน้าเดิม เพิ่มการเทียบหัวใบ

## 5. ผลกับ code

- Migration ใหม่ `supabase/migrations/0009_project_requests.sql` ไม่แก้ file เดิม
- Table `project_requests` เก็บหัวใบ, lines (jsonb), สถานะ, ผลตัดสิน และ actor ที่ส่ง ส่วน `project_request_versions` เก็บทุก version และแก้ไม่ได้ ใช้ trigger `protect_version` เดิม
- เพิ่ม column `project_id` ใน `plans`, `adjustments` และ `transfers` ว่างได้ เพราะใบปกติไม่มี project
- Function ใหม่: `create_project`, `save_project`, `delete_project`, `submit_project` (manager), `return_project`, `approve_project` (approver)
- `approve_project` ทำใน transaction เดียว lock ตามลำดับเดิม (ปี, budgets, ใบ) แล้วสร้างใบต่อด้วย function เดิมในนามของ Manager ที่ส่ง เพื่อใช้การเช็กชุดเดียวกัน ส่วน `create_transfer` รับเฉพาะ Accounting จึงแยกส่วนเช็กและ insert ออกมาเป็น helper ที่ใช้ร่วมกัน โดยสิทธิ์ของ `create_transfer` ไม่เปลี่ยน
- ใบที่สร้างต้องใช้แผนกของ project ไม่ใช่แผนกแรกใน scope ของ Manager
- รูปแบบแถว: `{id, act, b?, from?, name?, type?, cat?, amt, note}` โดย `act` เป็น `NEW`, `CHANGE`, `TRANSFER` หรือ `USE` และ `amt` ของ `CHANGE` เป็นผลต่างที่ติดลบได้
- `get_snapshot` เพิ่ม `projects` และ `prj` ในใบที่มาจาก project ส่วน `reset_sample_data` ลบ table ใหม่หลังใบที่อ้างถึง
- ข้อมูลตัวอย่าง: ใบ `SUBMITTED` 1 ใบ และ `RETURNED` 1 ใบ ใช้เฉพาะข้อมูลสมมติ
- หน้าจอใหม่แยกเป็น `src/ProjectRequest.jsx` และการคำนวณยอดเป็น `src/project.js` ไม่เพิ่มใน `View.jsx` เกินจำเป็น
- `src/snapshot.js` ต้องรักษา draft ของ project ที่กำลังพิมพ์ เหมือน Plan และ Adjust
- เพิ่ม function ใน `src/server/functions.js`
- แก้ `docs/db-contract.md` และ `CLAUDE.md` ได้แก่ คำศัพท์, domain model, roles, flows, หน้าจอ และ file ใหม่

ช่องจำนวนเงินยังรับเฉพาะเลขเต็มตามข้อจำกัดของ POC แต่ช่องผลต่างของ Change amount ต้องรับเครื่องหมายลบได้ การลดเป็นสีแดงและการเพิ่มเป็นสีเขียวตามกติกาเดิม

## 6. Test ที่ต้องมี

- ส่งโดยไม่มี title, description หรือรายการไม่ได้ แต่บันทึก draft ได้
- Projection, cost และวันที่ว่างได้ และไม่มีผลกับ ledger
- Approve ใบที่มีครบทุก action แล้วได้ Plan, Adjust และ Transfer ที่ถูกต้อง โดย ledger ยังไม่เปลี่ยน
- Approve ใบต่อทุกใบแล้วยอดใน ledger ตรงกับที่ขอ
- ใบที่มีแต่ Use as is approve ได้ และไม่สร้างใบใด
- Change amount ของงบที่ยังไม่มียอดตั้งต้นในปีนั้นไปอยู่ใน Plan
- ถ้ามี 1 รายการเช็กไม่ผ่านตอน approve ต้องไม่มีใบใดถูกสร้าง
- งบต้นทางถูกใช้ไประหว่างรอจนเงินไม่พอ, ชื่อถูกใช้ไปแล้ว หรือปีไม่ `OPEN` แล้ว ต้อง approve ไม่ได้
- ลดยอดและ transfer ออกจากงบเดียวกันรวมเกิน Available ไม่ได้
- งบเดียวเป็นทั้งฝ่ายรับและฝ่ายให้ในใบเดียวไม่ได้
- ใช้งบของแผนกอื่นไม่ได้ ทั้งต้นทางและปลายทาง
- Role อื่นนอกจาก Approver approve ไม่ได้ และ Manager แก้ project ของแผนกอื่นไม่ได้
- Approve version เก่าไม่ได้ และ version ที่ส่งแล้วแก้ไม่ได้
- ใบที่ถูกส่งกลับแก้และส่งใหม่ได้ โดยยัง link กับ project
- `bun run test` และ `bun run build` ผ่าน และลองสลับ role ตาม checklist ใน `CLAUDE.md`
