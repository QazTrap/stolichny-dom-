"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const payroll=require("./salary-2026.js");
const fixtures=[
  [
    {
      "gross": 300000
    },
    {
      "net": 250575,
      "opv": 30000,
      "vosms": 6000,
      "ipn": 13425,
      "opvr": 10500,
      "so": 13500,
      "oosms": 9000,
      "sn": 15840,
      "total": 348840
    }
  ],
  [
    {
      "gross": 300000,
      "regime": "ip"
    },
    {
      "sn": 4325,
      "total": 337325
    }
  ],
  [
    {
      "gross": 300000,
      "regime": "simple",
      "opvr": false
    },
    {
      "sn": 0,
      "opvr": 0,
      "total": 322500
    }
  ],
  [
    {
      "gross": 0
    },
    {
      "net": 0,
      "total": 0
    }
  ],
  [
    {
      "gross": 300000,
      "prior": 36762500
    },
    {
      "ipn": 20137.5
    }
  ],
  [
    {
      "gross": 10000000
    },
    {
      "opv": 425000,
      "vosms": 34000,
      "opvr": 148750,
      "so": 29750,
      "oosms": 102000
    }
  ]
];
fixtures.forEach(([args,expected],i)=>test("payroll scenario "+i,()=>{const actual=payroll(args);for(const [k,v] of Object.entries(expected))assert.equal(actual[k],v,k);}));
