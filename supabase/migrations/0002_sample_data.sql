-- Sample data for the POC. reset_sample_data() throws away every change and loads it again.
-- There is no real budget data here, and there must never be.

create function sample_data() returns jsonb language sql immutable as $fn$ select $sample$
{
"companies": [
  {"id":"company-a","name":"Company A"},
  {"id":"company-b","name":"Company B"}
],
"departments": [
  {"id":"company-a-mkt","company":"Company A","code":"MKT"},
  {"id":"company-a-it","company":"Company A","code":"IT"},
  {"id":"company-a-hr","company":"Company A","code":"HR"},
  {"id":"company-a-ops","company":"Company A","code":"OPS"},
  {"id":"company-b-mkt","company":"Company B","code":"MKT"},
  {"id":"company-b-ops","company":"Company B","code":"OPS"},
  {"id":"company-b-fin","company":"Company B","code":"FIN"}
],
"people": [
  {"id":"person-1","name":"Pakorn Wattanakul","department":"MKT, Company A"},
  {"id":"person-2","name":"Manassawee Thongdee","department":"MKT, Company A"},
  {"id":"person-3","name":"Teerapat Sukjai","department":"IT, Company A"},
  {"id":"person-4","name":"Onanong Prommas","department":"HR, Company A"},
  {"id":"person-5","name":"Kitti Saengthong","department":"OPS, Company A"},
  {"id":"person-6","name":"Nattaya Boonmee","department":"MKT, Company B"}
],
"gl": [
  {"company":"Company A","source":"D365BC","code":"10100","name":"Marketing & advertising"},
  {"company":"Company A","source":"D365BC","code":"10200","name":"Travel & entertainment"},
  {"company":"Company A","source":"D365BC","code":"10300","name":"Software & cloud"},
  {"company":"Company A","source":"D365BC","code":"10400","name":"Professional fees"},
  {"company":"Company A","source":"D365BC","code":"15100","name":"Computer equipment"},
  {"company":"Company A","source":"D365BC","code":"15200","name":"Software (capitalized)"},
  {"company":"Company A","source":"Peak","code":"400100","name":"Freight & logistics"},
  {"company":"Company A","source":"Peak","code":"400200","name":"Training & development"},
  {"company":"Company A","source":"Peak","code":"400300","name":"Office supplies"},
  {"company":"Company B","source":"D365BC","code":"10100","name":"Sales promotion"},
  {"company":"Company B","source":"D365BC","code":"10200","name":"Travel"},
  {"company":"Company B","source":"D365BC","code":"10500","name":"Rent & utilities"},
  {"company":"Company B","source":"Peak","code":"400100","name":"Delivery"},
  {"company":"Company B","source":"Peak","code":"400300","name":"Office supplies"}
],
"actors": [
  {"id":"accounting","role":"accounting","name":"Natcha Srisuk","scopes":[]},
  {"id":"owner","role":"owner","name":"Pakorn Wattanakul","scopes":[]},
  {"id":"approver","role":"approver","name":"Wipa Chanpen","scopes":[]},
  {"id":"viewer","role":"viewer","name":"Auditor","scopes":[]},
  {"id":"manager-mkt","role":"manager","name":"Siriporn Chaiwat","scopes":["MKT, Company A","MKT, Company B"]},
  {"id":"manager-it","role":"manager","name":"Anan Phromsiri","scopes":["IT, Company A"]}
],
"budgets": [
  {"id":"bgt_7k2m9qxa","co":"Company A","name":"Employee training","gl":"Company A|Peak:400200","owners":[{"t":"company","n":"Company A"}],"attrs":[{"k":"department","v":"HR"},{"k":"category","v":"Training"},{"k":"costType","v":"OPEX"},{"k":"project","v":""}]},
  {"id":"bgt_c4v8n1rt","co":"Company A","name":"Cloud infrastructure","gl":"Company A|D365BC:10300","owners":[{"t":"person","n":"Teerapat Sukjai"}],"attrs":[{"k":"department","v":"IT"},{"k":"category","v":"Cloud"},{"k":"costType","v":"OPEX"},{"k":"project","v":""}]},
  {"id":"bgt_w5n2c7bq","co":"Company A","name":"Laptops","gl":"Company A|D365BC:15100","owners":[{"t":"department","n":"IT, Company A"}],"attrs":[{"k":"department","v":"IT"},{"k":"category","v":"Equipment"},{"k":"costType","v":"CAPEX"},{"k":"project","v":""}]},
  {"id":"bgt_e3u6r9td","co":"Company A","name":"ERP upgrade","gl":"Company A|D365BC:15200","owners":[{"t":"person","n":"Teerapat Sukjai"},{"t":"department","n":"IT, Company A"}],"attrs":[{"k":"department","v":"IT"},{"k":"category","v":"Software"},{"k":"costType","v":"CAPEX"},{"k":"project","v":"ERP-2027"}]},
  {"id":"bgt_p93dz6hw","co":"Company A","name":"Software licenses","gl":"Company A|D365BC:10300","owners":[{"t":"department","n":"IT, Company A"}],"attrs":[{"k":"department","v":"IT"},{"k":"category","v":"Software"},{"k":"costType","v":"OPEX"},{"k":"project","v":""}]},
  {"id":"bgt_5fj0y7ke","co":"Company A","name":"Brand","gl":"Company A|D365BC:10100","owners":[{"t":"person","n":"Manassawee Thongdee"}],"attrs":[{"k":"department","v":"MKT"},{"k":"category","v":"Advertising"},{"k":"costType","v":"OPEX"},{"k":"project","v":""}]},
  {"id":"bgt_x81bs4mg","co":"Company A","name":"Event advertising","gl":"Company A|D365BC:10100","owners":[{"t":"department","n":"MKT, Company A"}],"attrs":[{"k":"department","v":"MKT"},{"k":"category","v":"Advertising"},{"k":"costType","v":"OPEX"},{"k":"project","v":"Event-2026"}]},
  {"id":"bgt_h6q3w0vn","co":"Company A","name":"Event travel","gl":"Company A|D365BC:10200","owners":[{"t":"person","n":"Pakorn Wattanakul"}],"attrs":[{"k":"department","v":"MKT"},{"k":"category","v":"Travel"},{"k":"costType","v":"OPEX"},{"k":"project","v":"Event-2026"}]},
  {"id":"bgt_2tr9e5cd","co":"Company A","name":"Product A launch","gl":"Company A|D365BC:10100","owners":[{"t":"person","n":"Pakorn Wattanakul"}],"attrs":[{"k":"department","v":"MKT"},{"k":"category","v":"Advertising"},{"k":"costType","v":"OPEX"},{"k":"project","v":"Launch-A"}]},
  {"id":"bgt_m0a7x4jp","co":"Company A","name":"Marketing travel","gl":"Company A|D365BC:10200","owners":[{"t":"person","n":"Pakorn Wattanakul"},{"t":"department","n":"MKT, Company A"}],"attrs":[{"k":"department","v":"MKT"},{"k":"category","v":"Travel"},{"k":"costType","v":"OPEX"},{"k":"project","v":""}]},
  {"id":"bgt_z8g1k6fy","co":"Company A","name":"Freight and warehousing","gl":"Company A|Peak:400100","owners":[{"t":"person","n":"Kitti Saengthong"},{"t":"department","n":"OPS, Company A"}],"attrs":[{"k":"department","v":"OPS"},{"k":"category","v":"Logistics"},{"k":"costType","v":"OPEX"},{"k":"project","v":""}]},
  {"id":"bgt_q4n7d2ha","co":"Company B","name":"Brand","gl":"Company B|D365BC:10100","owners":[{"t":"department","n":"MKT, Company B"}],"attrs":[{"k":"department","v":"MKT"},{"k":"category","v":"Advertising"},{"k":"costType","v":"OPEX"},{"k":"project","v":""}]},
  {"id":"bgt_t6y1s9pe","co":"Company B","name":"Office supplies","gl":"Company B|Peak:400300","owners":[{"t":"company","n":"Company B"}],"attrs":[{"k":"department","v":"OPS"},{"k":"category","v":""},{"k":"costType","v":"OPEX"},{"k":"project","v":""}]}
],
"ledger": [
  {"at":"2025-01-06 09:00","b":"bgt_7k2m9qxa","y":2025,"t":"ALLOCATE","amt":300000,"ref":"FY2025","by":"Natcha Srisuk"},
  {"at":"2025-01-06 09:00","b":"bgt_c4v8n1rt","y":2025,"t":"ALLOCATE","amt":1000000,"ref":"FY2025","by":"Natcha Srisuk"},
  {"at":"2025-01-06 09:00","b":"bgt_5fj0y7ke","y":2025,"t":"ALLOCATE","amt":650000,"ref":"FY2025","by":"Natcha Srisuk"},
  {"at":"2025-01-06 09:00","b":"bgt_m0a7x4jp","y":2025,"t":"ALLOCATE","amt":420000,"ref":"FY2025","by":"Natcha Srisuk"},
  {"at":"2025-01-06 09:00","b":"bgt_z8g1k6fy","y":2025,"t":"ALLOCATE","amt":1500000,"ref":"FY2025","by":"Natcha Srisuk"},
  {"at":"2026-01-05 09:00","b":"bgt_w5n2c7bq","y":2026,"t":"ALLOCATE","amt":600000,"ref":"FY2026","by":"Natcha Srisuk"},
  {"at":"2026-01-05 09:00","b":"bgt_7k2m9qxa","y":2026,"t":"ALLOCATE","amt":350000,"ref":"FY2026","by":"Natcha Srisuk"},
  {"at":"2026-01-05 09:00","b":"bgt_c4v8n1rt","y":2026,"t":"ALLOCATE","amt":1200000,"ref":"FY2026","by":"Natcha Srisuk"},
  {"at":"2026-01-05 09:00","b":"bgt_p93dz6hw","y":2026,"t":"ALLOCATE","amt":800000,"ref":"FY2026","by":"Natcha Srisuk"},
  {"at":"2026-01-05 09:00","b":"bgt_5fj0y7ke","y":2026,"t":"ALLOCATE","amt":700000,"ref":"FY2026","by":"Natcha Srisuk"},
  {"at":"2026-01-05 09:00","b":"bgt_x81bs4mg","y":2026,"t":"ALLOCATE","amt":400000,"ref":"FY2026","by":"Natcha Srisuk"},
  {"at":"2026-01-05 09:00","b":"bgt_h6q3w0vn","y":2026,"t":"ALLOCATE","amt":150000,"ref":"FY2026","by":"Natcha Srisuk"},
  {"at":"2026-01-05 09:00","b":"bgt_2tr9e5cd","y":2026,"t":"ALLOCATE","amt":1000000,"ref":"FY2026","by":"Natcha Srisuk"},
  {"at":"2026-01-05 09:00","b":"bgt_m0a7x4jp","y":2026,"t":"ALLOCATE","amt":480000,"ref":"FY2026","by":"Natcha Srisuk"},
  {"at":"2026-01-05 09:00","b":"bgt_z8g1k6fy","y":2026,"t":"ALLOCATE","amt":1650000,"ref":"FY2026","by":"Natcha Srisuk"},
  {"at":"2026-01-05 09:00","b":"bgt_q4n7d2ha","y":2026,"t":"ALLOCATE","amt":300000,"ref":"FY2026","by":"Natcha Srisuk"},
  {"at":"2026-01-05 09:00","b":"bgt_t6y1s9pe","y":2026,"t":"ALLOCATE","amt":120000,"ref":"FY2026","by":"Natcha Srisuk"},
  {"at":"2026-12-01 09:00","b":"bgt_e3u6r9td","y":2027,"t":"ALLOCATE","amt":2500000,"ref":"FY2027","by":"Natcha Srisuk"},
  {"at":"2026-12-01 09:00","b":"bgt_c4v8n1rt","y":2027,"t":"ALLOCATE","amt":1400000,"ref":"FY2027","by":"Natcha Srisuk"},
  {"at":"2026-12-01 09:00","b":"bgt_2tr9e5cd","y":2027,"t":"ALLOCATE","amt":900000,"ref":"FY2027","by":"Natcha Srisuk"},
  {"at":"2026-12-01 09:00","b":"bgt_m0a7x4jp","y":2027,"t":"ALLOCATE","amt":500000,"ref":"FY2027","by":"Natcha Srisuk"},
  {"at":"2025-04-02 10:20","b":"bgt_7k2m9qxa","y":2025,"t":"RESERVE","amt":260000,"ref":"RSV-1043","by":"Purchase Request"},
  {"at":"2025-04-28 16:05","b":"bgt_7k2m9qxa","y":2025,"t":"CONSUME","amt":255000,"ref":"RSV-1043","by":"ERP Adapter"},
  {"at":"2025-04-28 16:05","b":"bgt_7k2m9qxa","y":2025,"t":"RELEASE","amt":5000,"ref":"RSV-1043","by":"ERP Adapter"},
  {"at":"2025-04-20 10:20","b":"bgt_c4v8n1rt","y":2025,"t":"RESERVE","amt":960000,"ref":"RSV-1051","by":"Purchase Request"},
  {"at":"2025-04-28 16:05","b":"bgt_c4v8n1rt","y":2025,"t":"CONSUME","amt":948200,"ref":"RSV-1051","by":"ERP Adapter"},
  {"at":"2025-04-28 16:05","b":"bgt_c4v8n1rt","y":2025,"t":"RELEASE","amt":11800,"ref":"RSV-1051","by":"ERP Adapter"},
  {"at":"2025-06-11 10:20","b":"bgt_5fj0y7ke","y":2025,"t":"RESERVE","amt":610000,"ref":"RSV-1077","by":"Purchase Request"},
  {"at":"2025-06-28 16:05","b":"bgt_5fj0y7ke","y":2025,"t":"CONSUME","amt":598000,"ref":"RSV-1077","by":"ERP Adapter"},
  {"at":"2025-06-28 16:05","b":"bgt_5fj0y7ke","y":2025,"t":"RELEASE","amt":12000,"ref":"RSV-1077","by":"ERP Adapter"},
  {"at":"2025-07-08 10:20","b":"bgt_m0a7x4jp","y":2025,"t":"RESERVE","amt":390000,"ref":"RSV-1090","by":"Travel Request"},
  {"at":"2025-07-28 16:05","b":"bgt_m0a7x4jp","y":2025,"t":"CONSUME","amt":371400,"ref":"RSV-1090","by":"ERP Adapter"},
  {"at":"2025-07-28 16:05","b":"bgt_m0a7x4jp","y":2025,"t":"RELEASE","amt":18600,"ref":"RSV-1090","by":"ERP Adapter"},
  {"at":"2025-08-01 10:20","b":"bgt_z8g1k6fy","y":2025,"t":"RESERVE","amt":1420000,"ref":"RSV-1102","by":"Purchase Request"},
  {"at":"2025-08-28 16:05","b":"bgt_z8g1k6fy","y":2025,"t":"CONSUME","amt":1420000,"ref":"RSV-1102","by":"ERP Adapter"},
  {"at":"2026-03-12 10:20","b":"bgt_7k2m9qxa","y":2026,"t":"RESERVE","amt":180000,"ref":"RSV-2011","by":"Purchase Request"},
  {"at":"2026-03-28 16:05","b":"bgt_7k2m9qxa","y":2026,"t":"CONSUME","amt":172000,"ref":"RSV-2011","by":"ERP Adapter"},
  {"at":"2026-03-28 16:05","b":"bgt_7k2m9qxa","y":2026,"t":"RELEASE","amt":8000,"ref":"RSV-2011","by":"ERP Adapter"},
  {"at":"2026-11-20 10:20","b":"bgt_7k2m9qxa","y":2026,"t":"RESERVE","amt":60000,"ref":"RSV-2147","by":"Purchase Request"},
  {"at":"2026-03-30 10:20","b":"bgt_c4v8n1rt","y":2026,"t":"RESERVE","amt":900000,"ref":"RSV-2015","by":"Purchase Request"},
  {"at":"2026-03-28 16:05","b":"bgt_c4v8n1rt","y":2026,"t":"CONSUME","amt":880000,"ref":"RSV-2015","by":"ERP Adapter"},
  {"at":"2026-03-28 16:05","b":"bgt_c4v8n1rt","y":2026,"t":"RELEASE","amt":20000,"ref":"RSV-2015","by":"ERP Adapter"},
  {"at":"2026-10-28 10:20","b":"bgt_c4v8n1rt","y":2026,"t":"RESERVE","amt":200000,"ref":"RSV-2129","by":"Purchase Request"},
  {"at":"2026-12-18 10:20","b":"bgt_c4v8n1rt","y":2026,"t":"RESERVE","amt":120000,"ref":"RSV-2160","by":"Purchase Request"},
  {"at":"2026-05-06 10:20","b":"bgt_p93dz6hw","y":2026,"t":"RESERVE","amt":640000,"ref":"RSV-2032","by":"Purchase Request"},
  {"at":"2026-05-28 16:05","b":"bgt_p93dz6hw","y":2026,"t":"CONSUME","amt":640000,"ref":"RSV-2032","by":"ERP Adapter"},
  {"at":"2026-12-02 10:20","b":"bgt_p93dz6hw","y":2026,"t":"RESERVE","amt":70000,"ref":"RSV-2151","by":"Purchase Request"},
  {"at":"2026-05-19 10:20","b":"bgt_5fj0y7ke","y":2026,"t":"RESERVE","amt":420000,"ref":"RSV-2040","by":"Purchase Request"},
  {"at":"2026-05-28 16:05","b":"bgt_5fj0y7ke","y":2026,"t":"CONSUME","amt":405500,"ref":"RSV-2040","by":"ERP Adapter"},
  {"at":"2026-05-28 16:05","b":"bgt_5fj0y7ke","y":2026,"t":"RELEASE","amt":14500,"ref":"RSV-2040","by":"ERP Adapter"},
  {"at":"2026-08-14 10:20","b":"bgt_x81bs4mg","y":2026,"t":"RESERVE","amt":350000,"ref":"RSV-2098","by":"Purchase Request"},
  {"at":"2026-08-28 16:05","b":"bgt_x81bs4mg","y":2026,"t":"CONSUME","amt":347000,"ref":"RSV-2098","by":"ERP Adapter"},
  {"at":"2026-08-28 16:05","b":"bgt_x81bs4mg","y":2026,"t":"RELEASE","amt":3000,"ref":"RSV-2098","by":"ERP Adapter"},
  {"at":"2026-11-17 10:20","b":"bgt_x81bs4mg","y":2026,"t":"RESERVE","amt":40000,"ref":"RSV-2144","by":"Purchase Request"},
  {"at":"2026-08-15 10:20","b":"bgt_h6q3w0vn","y":2026,"t":"RESERVE","amt":90000,"ref":"RSV-2101","by":"Travel Request"},
  {"at":"2026-08-28 16:05","b":"bgt_h6q3w0vn","y":2026,"t":"CONSUME","amt":86300,"ref":"RSV-2101","by":"ERP Adapter"},
  {"at":"2026-08-28 16:05","b":"bgt_h6q3w0vn","y":2026,"t":"RELEASE","amt":3700,"ref":"RSV-2101","by":"ERP Adapter"},
  {"at":"2026-06-22 10:20","b":"bgt_2tr9e5cd","y":2026,"t":"RESERVE","amt":620000,"ref":"RSV-2063","by":"Purchase Request"},
  {"at":"2026-06-28 16:05","b":"bgt_2tr9e5cd","y":2026,"t":"CONSUME","amt":601000,"ref":"RSV-2063","by":"ERP Adapter"},
  {"at":"2026-06-28 16:05","b":"bgt_2tr9e5cd","y":2026,"t":"RELEASE","amt":19000,"ref":"RSV-2063","by":"ERP Adapter"},
  {"at":"2026-11-04 10:20","b":"bgt_2tr9e5cd","y":2026,"t":"RESERVE","amt":150000,"ref":"RSV-2136","by":"Purchase Request"},
  {"at":"2026-04-08 10:20","b":"bgt_m0a7x4jp","y":2026,"t":"RESERVE","amt":260000,"ref":"RSV-2021","by":"Travel Request"},
  {"at":"2026-04-28 16:05","b":"bgt_m0a7x4jp","y":2026,"t":"CONSUME","amt":248600,"ref":"RSV-2021","by":"ERP Adapter"},
  {"at":"2026-04-28 16:05","b":"bgt_m0a7x4jp","y":2026,"t":"RELEASE","amt":11400,"ref":"RSV-2021","by":"ERP Adapter"},
  {"at":"2026-11-09 10:20","b":"bgt_m0a7x4jp","y":2026,"t":"RESERVE","amt":85000,"ref":"RSV-2139","by":"Travel Request"},
  {"at":"2026-02-17 10:20","b":"bgt_z8g1k6fy","y":2026,"t":"RESERVE","amt":1300000,"ref":"RSV-2007","by":"Purchase Request"},
  {"at":"2026-02-28 16:05","b":"bgt_z8g1k6fy","y":2026,"t":"CONSUME","amt":1284000,"ref":"RSV-2007","by":"ERP Adapter"},
  {"at":"2026-02-28 16:05","b":"bgt_z8g1k6fy","y":2026,"t":"RELEASE","amt":16000,"ref":"RSV-2007","by":"ERP Adapter"},
  {"at":"2026-11-12 10:20","b":"bgt_z8g1k6fy","y":2026,"t":"RESERVE","amt":210000,"ref":"RSV-2141","by":"Purchase Request"},
  {"at":"2026-07-06 10:20","b":"bgt_q4n7d2ha","y":2026,"t":"RESERVE","amt":180000,"ref":"RSV-2071","by":"Purchase Request"},
  {"at":"2026-07-28 16:05","b":"bgt_q4n7d2ha","y":2026,"t":"CONSUME","amt":176000,"ref":"RSV-2071","by":"ERP Adapter"},
  {"at":"2026-07-28 16:05","b":"bgt_q4n7d2ha","y":2026,"t":"RELEASE","amt":4000,"ref":"RSV-2071","by":"ERP Adapter"},
  {"at":"2026-11-24 10:20","b":"bgt_t6y1s9pe","y":2026,"t":"RESERVE","amt":30000,"ref":"RSV-2148","by":"Purchase Request"},
  {"at":"2026-12-04 10:20","b":"bgt_m0a7x4jp","y":2027,"t":"RESERVE","amt":220000,"ref":"RSV-2153","by":"Travel Request"},
  {"at":"2026-12-11 10:20","b":"bgt_m0a7x4jp","y":2027,"t":"RESERVE","amt":130000,"ref":"RSV-2156","by":"Travel Request"},
  {"at":"2026-12-21 10:20","b":"bgt_m0a7x4jp","y":2027,"t":"RESERVE","amt":150000,"ref":"RSV-2163","by":"Travel Request"},
  {"at":"2026-12-14 10:20","b":"bgt_2tr9e5cd","y":2027,"t":"RESERVE","amt":240000,"ref":"RSV-2158","by":"Purchase Request"},
  {"at":"2026-09-03 11:00","b":"bgt_2tr9e5cd","y":2026,"t":"TRANSFER_OUT","amt":50000,"ref":"TRF-013","by":"Wipa Chanpen"},
  {"at":"2026-09-03 11:00","b":"bgt_h6q3w0vn","y":2026,"t":"TRANSFER_IN","amt":50000,"ref":"TRF-013","by":"Wipa Chanpen"}
],
"resv": [
  {"id":"RSV-1043","b":"bgt_7k2m9qxa","y":2025,"amt":260000,"held":260000,"over":0,"st":"SETTLED","at":"2025-04-02","sys":"Purchase Request","ref":"PR-25-0112","by":"Onanong Prommas","act":255000},
  {"id":"RSV-1051","b":"bgt_c4v8n1rt","y":2025,"amt":960000,"held":960000,"over":0,"st":"SETTLED","at":"2025-04-20","sys":"Purchase Request","ref":"PR-25-0140","by":"Teerapat Sukjai","act":948200},
  {"id":"RSV-1077","b":"bgt_5fj0y7ke","y":2025,"amt":610000,"held":610000,"over":0,"st":"SETTLED","at":"2025-06-11","sys":"Purchase Request","ref":"PR-25-0201","by":"Manassawee Thongdee","act":598000},
  {"id":"RSV-1090","b":"bgt_m0a7x4jp","y":2025,"amt":390000,"held":390000,"over":0,"st":"SETTLED","at":"2025-07-08","sys":"Travel Request","ref":"TR-25-0077","by":"Manassawee Thongdee","act":371400},
  {"id":"RSV-1102","b":"bgt_z8g1k6fy","y":2025,"amt":1420000,"held":1420000,"over":0,"st":"SETTLED","at":"2025-08-01","sys":"Purchase Request","ref":"PR-25-0260","by":"Kitti Saengthong","act":1420000},
  {"id":"RSV-2011","b":"bgt_7k2m9qxa","y":2026,"amt":180000,"held":180000,"over":0,"st":"SETTLED","at":"2026-03-12","sys":"Purchase Request","ref":"PR-26-0088","by":"Onanong Prommas","act":172000},
  {"id":"RSV-2147","b":"bgt_7k2m9qxa","y":2026,"amt":60000,"held":60000,"over":0,"st":"HELD","at":"2026-11-20","sys":"Purchase Request","ref":"PR-26-0391","by":"Onanong Prommas"},
  {"id":"RSV-2015","b":"bgt_c4v8n1rt","y":2026,"amt":900000,"held":900000,"over":0,"st":"SETTLED","at":"2026-03-30","sys":"Purchase Request","ref":"PR-26-0102","by":"Teerapat Sukjai","act":880000},
  {"id":"RSV-2129","b":"bgt_c4v8n1rt","y":2026,"amt":200000,"held":200000,"over":0,"st":"HELD","at":"2026-10-28","sys":"Purchase Request","ref":"PR-26-0350","by":"Teerapat Sukjai"},
  {"id":"RSV-2160","b":"bgt_c4v8n1rt","y":2026,"amt":180000,"held":120000,"over":60000,"st":"PENDING_APPROVAL","at":"2026-12-18","sys":"Purchase Request","ref":"PR-26-0422","by":"Teerapat Sukjai"},
  {"id":"RSV-2032","b":"bgt_p93dz6hw","y":2026,"amt":640000,"held":640000,"over":0,"st":"SETTLED","at":"2026-05-06","sys":"Purchase Request","ref":"PR-26-0151","by":"Teerapat Sukjai","act":640000},
  {"id":"RSV-2151","b":"bgt_p93dz6hw","y":2026,"amt":70000,"held":70000,"over":0,"st":"HELD","at":"2026-12-02","sys":"Purchase Request","ref":"PR-26-0402","by":"Teerapat Sukjai","fx":"from USD 2,000"},
  {"id":"RSV-2040","b":"bgt_5fj0y7ke","y":2026,"amt":420000,"held":420000,"over":0,"st":"SETTLED","at":"2026-05-19","sys":"Purchase Request","ref":"PR-26-0163","by":"Manassawee Thongdee","act":405500},
  {"id":"RSV-2098","b":"bgt_x81bs4mg","y":2026,"amt":350000,"held":350000,"over":0,"st":"SETTLED","at":"2026-08-14","sys":"Purchase Request","ref":"PR-26-0270","by":"Manassawee Thongdee","act":347000},
  {"id":"RSV-2144","b":"bgt_x81bs4mg","y":2026,"amt":40000,"held":40000,"over":0,"st":"HELD","at":"2026-11-17","sys":"Purchase Request","ref":"PR-26-0384","by":"Manassawee Thongdee"},
  {"id":"RSV-2101","b":"bgt_h6q3w0vn","y":2026,"amt":90000,"held":90000,"over":0,"st":"SETTLED","at":"2026-08-15","sys":"Travel Request","ref":"TR-26-0093","by":"Pakorn Wattanakul","act":86300},
  {"id":"RSV-2063","b":"bgt_2tr9e5cd","y":2026,"amt":620000,"held":620000,"over":0,"st":"SETTLED","at":"2026-06-22","sys":"Purchase Request","ref":"PR-26-0198","by":"Pakorn Wattanakul","act":601000},
  {"id":"RSV-2136","b":"bgt_2tr9e5cd","y":2026,"amt":150000,"held":150000,"over":0,"st":"HELD","at":"2026-11-04","sys":"Purchase Request","ref":"PR-26-0366","by":"Pakorn Wattanakul"},
  {"id":"RSV-2021","b":"bgt_m0a7x4jp","y":2026,"amt":260000,"held":260000,"over":0,"st":"SETTLED","at":"2026-04-08","sys":"Travel Request","ref":"TR-26-0041","by":"Manassawee Thongdee","act":248600},
  {"id":"RSV-2139","b":"bgt_m0a7x4jp","y":2026,"amt":85000,"held":85000,"over":0,"st":"HELD","at":"2026-11-09","sys":"Travel Request","ref":"TR-26-0128","by":"Manassawee Thongdee"},
  {"id":"RSV-2007","b":"bgt_z8g1k6fy","y":2026,"amt":1300000,"held":1300000,"over":0,"st":"SETTLED","at":"2026-02-17","sys":"Purchase Request","ref":"PR-26-0059","by":"Kitti Saengthong","act":1284000},
  {"id":"RSV-2141","b":"bgt_z8g1k6fy","y":2026,"amt":210000,"held":210000,"over":0,"st":"HELD","at":"2026-11-12","sys":"Purchase Request","ref":"PR-26-0377","by":"Kitti Saengthong"},
  {"id":"RSV-2071","b":"bgt_q4n7d2ha","y":2026,"amt":180000,"held":180000,"over":0,"st":"SETTLED","at":"2026-07-06","sys":"Purchase Request","ref":"PR-26-0221","by":"Nattaya Boonmee","act":176000},
  {"id":"RSV-2148","b":"bgt_t6y1s9pe","y":2026,"amt":30000,"held":30000,"over":0,"st":"HELD","at":"2026-11-24","sys":"Purchase Request","ref":"PR-26-0395","by":"Nattaya Boonmee"},
  {"id":"RSV-2153","b":"bgt_m0a7x4jp","y":2027,"amt":220000,"held":220000,"over":0,"st":"HELD","at":"2026-12-04","sys":"Travel Request","ref":"TR-26-0135","by":"Manassawee Thongdee"},
  {"id":"RSV-2156","b":"bgt_m0a7x4jp","y":2027,"amt":130000,"held":130000,"over":0,"st":"HELD","at":"2026-12-11","sys":"Travel Request","ref":"TR-26-0139","by":"Manassawee Thongdee"},
  {"id":"RSV-2163","b":"bgt_m0a7x4jp","y":2027,"amt":200000,"held":150000,"over":50000,"st":"PENDING_APPROVAL","at":"2026-12-21","sys":"Travel Request","ref":"TR-26-0144","by":"Manassawee Thongdee"},
  {"id":"RSV-2158","b":"bgt_2tr9e5cd","y":2027,"amt":240000,"held":240000,"over":0,"st":"HELD","at":"2026-12-14","sys":"Purchase Request","ref":"PR-26-0415","by":"Pakorn Wattanakul"}
],
"transfers": [
  {"id":"TRF-014","from":"bgt_5fj0y7ke","to":"bgt_x81bs4mg","y":2026,"amt":80000,"reason":"More ads for the year-end event","by":"Natcha Srisuk","at":"2026-12-19","st":"PENDING_APPROVAL"},
  {"id":"TRF-013","from":"bgt_2tr9e5cd","to":"bgt_h6q3w0vn","y":2026,"amt":50000,"reason":"Extra travel for the event team","by":"Natcha Srisuk","at":"2026-09-02","st":"APPROVED","dBy":"Wipa Chanpen","dAt":"2026-09-03 11:00"},
  {"id":"TRF-012","from":"bgt_p93dz6hw","to":"bgt_c4v8n1rt","y":2026,"amt":150000,"reason":"Reuse budget from licenses not renewed","by":"Natcha Srisuk","at":"2026-08-20","st":"REJECTED","dBy":"Wipa Chanpen","dAt":"2026-08-21 09:40","dNote":"License renewals not confirmed yet"}
],
"plans": [
  {"id":"PLN-003","y":2027,"co":"Company A","dept":"MKT","by":"Siriporn Chaiwat","st":"DRAFT","at":"","lines":[{"id":1,"b":"bgt_5fj0y7ke","amt":735000,"reason":"Media rates up about 5%"},{"id":2,"b":"bgt_x81bs4mg","amt":420000,"reason":""},{"id":3,"name":"Influencer campaign","cat":"Advertising","cost":"OPEX","amt":300000,"reason":"New channel for Product A"},{"id":4,"name":"Customer roadshow","cat":"Travel","cost":"OPEX","amt":250000,"reason":"Four cities, Q2 and Q3"}]},
  {"id":"PLN-002","y":2027,"co":"Company A","dept":"IT","by":"Anan Phromsiri","st":"SUBMITTED","at":"2026-12-21","vers":[{"n":1,"at":"2026-12-17 13:20","by":"Anan Phromsiri","st":"RETURNED","dBy":"Natcha Srisuk","dAt":"2026-12-18 14:10","note":"Licenses are too high for 12 seats. The team offsite belongs in the HR training budget.","lines":[{"id":1,"b":"bgt_p93dz6hw","amt":950000,"reason":"More seats"},{"id":2,"b":"bgt_w5n2c7bq","amt":650000,"reason":"Replace 15 laptops"},{"id":3,"name":"Security audit","cat":"Software","cost":"OPEX","amt":300000,"reason":"Required by the new policy"},{"id":5,"name":"Team offsite","cat":"Travel","cost":"OPEX","amt":120000,"reason":"Yearly planning"}],"reason":""},{"n":2,"at":"2026-12-21 09:45","by":"Anan Phromsiri","st":"SUBMITTED","lines":[{"id":1,"b":"bgt_p93dz6hw","amt":850000,"reason":"12 more seats"},{"id":2,"b":"bgt_w5n2c7bq","amt":650000,"reason":"Replace 15 laptops"},{"id":3,"name":"Security audit","cat":"Software","cost":"OPEX","amt":300000,"reason":"Required by the new policy"},{"id":4,"name":"Monitoring tools","cat":"Cloud","cost":"OPEX","amt":180000,"reason":"Alerts for production systems"}],"reason":""}],"lines":[{"id":1,"b":"bgt_p93dz6hw","amt":850000,"reason":"12 more seats"},{"id":2,"b":"bgt_w5n2c7bq","amt":650000,"reason":"Replace 15 laptops"},{"id":3,"name":"Security audit","cat":"Software","cost":"OPEX","amt":300000,"reason":"Required by the new policy"},{"id":4,"name":"Monitoring tools","cat":"Cloud","cost":"OPEX","amt":180000,"reason":"Alerts for production systems"}]},
  {"id":"PLN-001","y":2027,"co":"Company A","dept":"MKT","by":"Siriporn Chaiwat","st":"APPROVED","at":"2026-11-24","dBy":"Natcha Srisuk","dAt":"2026-12-01 09:00","note":"Launch amount reduced by 100,000","vers":[{"n":1,"at":"2026-11-24 10:05","by":"Siriporn Chaiwat","st":"APPROVED","dBy":"Natcha Srisuk","dAt":"2026-12-01 09:00","note":"Launch amount reduced by 100,000","lines":[{"id":1,"b":"bgt_m0a7x4jp","amt":500000,"ok":true,"appr":500000,"reason":""},{"id":2,"b":"bgt_2tr9e5cd","amt":1000000,"ok":true,"appr":900000,"reason":"Second phase of the launch"}],"reason":""}],"lines":[{"id":1,"b":"bgt_m0a7x4jp","amt":500000,"ok":true,"appr":500000,"reason":""},{"id":2,"b":"bgt_2tr9e5cd","amt":1000000,"ok":true,"appr":900000,"reason":"Second phase of the launch"}]}
],
"adjs": [
  {"id":"ADJ-002","y":2026,"co":"Company A","dept":"MKT","by":"Siriporn Chaiwat","st":"RETURNED","at":"2026-12-18","dBy":"Natcha Srisuk","dAt":"2026-12-19 11:30","dNote":"Brand still has invoices coming. Keep at least 600,000 there.","reason":"Brand campaign finished early, events need more","vers":[{"n":1,"at":"2026-12-18 16:00","by":"Siriporn Chaiwat","st":"RETURNED","dBy":"Natcha Srisuk","dAt":"2026-12-19 11:30","note":"Brand still has invoices coming. Keep at least 600,000 there.","reason":"Brand campaign finished early","lines":[{"b":"bgt_5fj0y7ke","from":700000,"amt":500000,"note":""},{"b":"bgt_x81bs4mg","from":400000,"amt":500000,"note":"Extra ad slots"},{"b":"bgt_m0a7x4jp","from":480000,"amt":580000,"note":"Two more trips"}]}],"lines":[{"b":"bgt_5fj0y7ke","from":700000,"amt":600000,"note":""},{"b":"bgt_x81bs4mg","from":400000,"amt":460000,"note":"Extra ad slots"},{"b":"bgt_m0a7x4jp","from":480000,"amt":520000,"note":"Two more trips"}]},
  {"id":"ADJ-001","y":2026,"co":"Company A","dept":"IT","by":"Anan Phromsiri","st":"SUBMITTED","at":"2026-12-21","reason":"Cloud usage grew, laptop replacement moved to next year","vers":[{"n":1,"at":"2026-12-21 10:30","by":"Anan Phromsiri","st":"SUBMITTED","lines":[{"b":"bgt_c4v8n1rt","from":1200000,"amt":1300000,"note":"New production workload"},{"b":"bgt_w5n2c7bq","from":600000,"amt":450000,"note":"Replace 10 laptops, not 15"},{"b":"bgt_p93dz6hw","from":800000,"amt":850000,"note":""}],"reason":"Cloud usage grew, laptop replacement moved to next year"}],"lines":[{"b":"bgt_c4v8n1rt","from":1200000,"amt":1300000,"note":"New production workload"},{"b":"bgt_w5n2c7bq","from":600000,"amt":450000,"note":"Replace 10 laptops, not 15"},{"b":"bgt_p93dz6hw","from":800000,"amt":850000,"note":""}]}
],
"adefs": [
  {"k":"department","type":"list","sys":true,"ext":true,"opts":["MKT","IT","HR","OPS","FIN"]},
  {"k":"category","type":"list","sys":true,"opts":["Advertising","Cloud","Equipment","Logistics","Software","Training","Travel"]},
  {"k":"costType","type":"list","sys":true,"opts":["OPEX","CAPEX"]},
  {"k":"project","type":"text","sys":true,"opts":[]},
  {"k":"region","type":"list","opts":["TH","SG"]}
],
"years": {"2025":"CLOSED","2026":"OPEN","2027":"OPEN"}
}
$sample$::jsonb $fn$;

create function bkk(p text) returns timestamptz language sql immutable as $$
  select nullif(p, '')::timestamp at time zone 'Asia/Bangkok'
$$;

create function reset_sample_data() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s jsonb := sample_data();
  x jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended('reset', 0));
  perform set_config('app.resetting', 'on', true);
  -- Not truncate: someone who opens the page during a reset must see the old data, not empty tables.
  -- "where true" because Supabase refuses a delete without a condition.
  delete from adjustment_versions where true;
  delete from adjustments where true;
  delete from plan_versions where true;
  delete from plans where true;
  delete from transfers where true;
  delete from reservations where true;
  delete from ledger_entries where true;
  delete from budget_attributes where true;
  delete from budget_owners where true;
  delete from budgets where true;
  delete from attribute_definitions where true;
  delete from fiscal_years where true;
  delete from actor_scopes where true;
  delete from actors where true;
  delete from gl_accounts where true;
  delete from people where true;
  delete from departments where true;
  delete from companies where true;
  perform set_config('app.resetting', 'off', true);

  insert into companies (id, name) select v ->> 'id', v ->> 'name' from jsonb_array_elements(s -> 'companies') with ordinality t (v, i) order by i;
  insert into departments (id, company_id, code)
    select v ->> 'id', c.id, v ->> 'code' from jsonb_array_elements(s -> 'departments') with ordinality t (v, i)
    join companies c on c.name = v ->> 'company' order by i;
  insert into people (id, name, department_id)
    select v ->> 'id', v ->> 'name', d.id from jsonb_array_elements(s -> 'people') with ordinality t (v, i)
    join (departments d join companies c on c.id = d.company_id) on d.code || ', ' || c.name = v ->> 'department' order by i;
  insert into gl_accounts (id, company_id, source, code, name)
    select c.id || ':' || (v ->> 'source') || ':' || (v ->> 'code'), c.id, v ->> 'source', v ->> 'code', v ->> 'name'
    from jsonb_array_elements(s -> 'gl') v join companies c on c.name = v ->> 'company';
  insert into actors (id, role, name) select v ->> 'id', v ->> 'role', v ->> 'name' from jsonb_array_elements(s -> 'actors') v;
  insert into actor_scopes (actor_id, department_id)
    select v ->> 'id', d.id from jsonb_array_elements(s -> 'actors') v, jsonb_array_elements_text(v -> 'scopes') n
    join (departments d join companies c on c.id = d.company_id) on d.code || ', ' || c.name = n;
  insert into fiscal_years (year, status) select key::int, value from jsonb_each_text(s -> 'years');
  insert into attribute_definitions (key, type, options, is_default, is_external)
    select v ->> 'k', v ->> 'type',
      case when v ? 'ext' then '{}' else array(select jsonb_array_elements_text(v -> 'opts')) end,
      coalesce((v ->> 'sys')::boolean, false), coalesce((v ->> 'ext')::boolean, false)
    from jsonb_array_elements(s -> 'adefs') with ordinality t (v, i) order by i;

  for x in select v from jsonb_array_elements(s -> 'budgets') with ordinality t (v, i) order by i loop
    insert into budgets (id, name, company_id, gl_account_id)
      select x ->> 'id', x ->> 'name', c.id, g.id from companies c join gl_accounts g on g.company_id = c.id
      where c.name || '|' || g.source || ':' || g.code = x ->> 'gl';
    perform set_owners(x ->> 'id', x -> 'owners');
    perform set_attributes(x ->> 'id', x -> 'attrs');
  end loop;

  insert into ledger_entries (at, budget_id, year, type, amount, ref, actor)
    select bkk(v ->> 'at'), v ->> 'b', (v ->> 'y')::int, v ->> 't', (v ->> 'amt')::numeric, v ->> 'ref', v ->> 'by'
    from jsonb_array_elements(s -> 'ledger') with ordinality t (v, i) order by i;
  insert into reservations (id, budget_id, year, amount, held, over, actual, status, source_system, source_ref, requester, currency_note, requested_at)
    select v ->> 'id', v ->> 'b', (v ->> 'y')::int, (v ->> 'amt')::numeric, (v ->> 'held')::numeric, (v ->> 'over')::numeric,
      (v ->> 'act')::numeric, v ->> 'st', v ->> 'sys', v ->> 'ref', v ->> 'by', v ->> 'fx', bkk(v ->> 'at')
    from jsonb_array_elements(s -> 'resv') with ordinality t (v, i) order by i;
  insert into transfers (id, from_budget_id, to_budget_id, year, amount, reason, status, requested_by, requested_at, decided_by, decided_at, decision_note)
    select v ->> 'id', v ->> 'from', v ->> 'to', (v ->> 'y')::int, (v ->> 'amt')::numeric, v ->> 'reason', v ->> 'st', v ->> 'by',
      bkk(v ->> 'at'), v ->> 'dBy', bkk(v ->> 'dAt'), v ->> 'dNote'
    from jsonb_array_elements(s -> 'transfers') with ordinality t (v, i) order by i desc;

  insert into plans (id, department_id, year, status, lines, created_by, submitted_at, decided_by, decided_at, note)
    select v ->> 'id', d.id, (v ->> 'y')::int, v ->> 'st', v -> 'lines', v ->> 'by', bkk(v ->> 'at'), v ->> 'dBy', bkk(v ->> 'dAt'), v ->> 'note'
    from jsonb_array_elements(s -> 'plans') with ordinality t (v, i)
    join (departments d join companies c on c.id = d.company_id) on d.code = v ->> 'dept' and c.name = v ->> 'co' order by i;
  insert into plan_versions (plan_id, number, submitted_at, submitted_by, lines, reason, status, decided_by, decided_at, note)
    select v ->> 'id', (n ->> 'n')::int, bkk(n ->> 'at'), n ->> 'by', n -> 'lines', n ->> 'reason', n ->> 'st', n ->> 'dBy', bkk(n ->> 'dAt'), n ->> 'note'
    from jsonb_array_elements(s -> 'plans') v, jsonb_array_elements(v -> 'vers') n;
  insert into adjustments (id, department_id, year, reason, status, lines, created_by, submitted_at, decided_by, decided_at, note)
    select v ->> 'id', d.id, (v ->> 'y')::int, v ->> 'reason', v ->> 'st', v -> 'lines', v ->> 'by', bkk(v ->> 'at'), v ->> 'dBy', bkk(v ->> 'dAt'), v ->> 'dNote'
    from jsonb_array_elements(s -> 'adjs') with ordinality t (v, i)
    join (departments d join companies c on c.id = d.company_id) on d.code = v ->> 'dept' and c.name = v ->> 'co' order by i;
  insert into adjustment_versions (adjustment_id, number, submitted_at, submitted_by, lines, reason, status, decided_by, decided_at, note)
    select v ->> 'id', (n ->> 'n')::int, bkk(n ->> 'at'), n ->> 'by', n -> 'lines', n ->> 'reason', n ->> 'st', n ->> 'dBy', bkk(n ->> 'dAt'), n ->> 'note'
    from jsonb_array_elements(s -> 'adjs') v, jsonb_array_elements(v -> 'vers') n;

  perform setval('reservation_no', (select max(substr(id, 5)::int) from reservations));
  perform setval('transfer_no', (select max(substr(id, 5)::int) from transfers));
  perform setval('plan_no', (select max(substr(id, 5)::int) from plans));
  perform setval('adjustment_no', (select max(substr(id, 5)::int) from adjustments));
  return '{}';
end $$;

revoke all on function sample_data(), bkk(text), reset_sample_data() from public, anon, authenticated, service_role;
grant execute on function reset_sample_data() to service_role;
