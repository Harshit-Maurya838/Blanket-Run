// Phase 1 seed script: populates 8 bundles, 4 shelters, and 3 volunteers in DynamoDB.
// Run: TABLE_NAME=BlanketRun AWS_REGION=ap-southeast-2 npm run seed
import { PutCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, TABLE_NAME } from "../src/lib/db.ts";
import type { BundleRecord, ShelterRecord, VolunteerRecord } from "../src/lib/types.ts";

const now = Date.now();

const bundles: BundleRecord[] = [
  {
    PK: "BUNDLE#101",
    SK: "META",
    id: "101",
    items: "40 Wool Blankets",
    qty: 40,
    pointName: "Hauz Khas Collection Hub",
    zone: "South Delhi",
    status: "AVAILABLE",
    updatedAt: now,
  },
  {
    PK: "BUNDLE#102",
    SK: "META",
    id: "102",
    items: "25 Puffer Jackets",
    qty: 25,
    pointName: "Saket Community Center",
    zone: "South Delhi",
    status: "AVAILABLE",
    updatedAt: now,
  },
  {
    PK: "BUNDLE#103",
    SK: "META",
    id: "103",
    items: "30 Kids Winter Kits",
    qty: 30,
    pointName: "Connaught Place Dropoff",
    zone: "Central Delhi",
    status: "AVAILABLE",
    updatedAt: now,
  },
  {
    PK: "BUNDLE#104",
    SK: "META",
    id: "104",
    items: "50 Thermal Blankets",
    qty: 50,
    pointName: "Kashmere Gate Depot",
    zone: "North Delhi",
    status: "AVAILABLE",
    updatedAt: now,
  },
  {
    PK: "BUNDLE#105",
    SK: "META",
    id: "105",
    items: "20 Heavy Quilts",
    qty: 20,
    pointName: "Mayur Vihar Phase 1 Hub",
    zone: "East Delhi",
    status: "AVAILABLE",
    updatedAt: now,
  },
  {
    PK: "BUNDLE#106",
    SK: "META",
    id: "106",
    items: "35 Fleece Hoodies",
    qty: 35,
    pointName: "Rajouri Garden Store",
    zone: "West Delhi",
    status: "AVAILABLE",
    updatedAt: now,
  },
  {
    PK: "BUNDLE#107",
    SK: "META",
    id: "107",
    items: "18 Kids Sweaters & Caps",
    qty: 18,
    pointName: "Lajpat Nagar Relief Point",
    zone: "South Delhi",
    status: "AVAILABLE",
    updatedAt: now,
  },
  {
    PK: "BUNDLE#108",
    SK: "META",
    id: "108",
    items: "45 Emergency Foil & Wool Blankets",
    qty: 45,
    pointName: "Nizamuddin Station Point",
    zone: "Central Delhi",
    status: "AVAILABLE",
    updatedAt: now,
  },
];

const shelters: ShelterRecord[] = [
  {
    PK: "SHELTER#s1",
    SK: "META",
    id: "s1",
    name: "AIIMS Night Shelter",
    zone: "South Delhi",
    stock: { blankets: 18, jackets: 12, kidsWear: 8 },
    threshold: { blankets: 15, jackets: 10, kidsWear: 5 },
    updatedAt: now,
  },
  {
    PK: "SHELTER#s2",
    SK: "META",
    id: "s2",
    name: "Yamuna Pushta Rain Basera",
    zone: "Central Delhi",
    stock: { blankets: 24, jackets: 14, kidsWear: 10 },
    threshold: { blankets: 20, jackets: 10, kidsWear: 8 },
    updatedAt: now,
  },
  {
    PK: "SHELTER#s3",
    SK: "META",
    id: "s3",
    name: "Kashmere Gate Shelter #4",
    zone: "North Delhi",
    stock: { blankets: 22, jackets: 9, kidsWear: 6 },
    threshold: { blankets: 15, jackets: 8, kidsWear: 5 },
    updatedAt: now,
  },
  {
    PK: "SHELTER#s4",
    SK: "META",
    id: "s4",
    name: "Anand Vihar Transit Shelter",
    zone: "East Delhi",
    stock: { blankets: 16, jackets: 11, kidsWear: 7 },
    threshold: { blankets: 12, jackets: 8, kidsWear: 5 },
    updatedAt: now,
  },
];

const volunteers: VolunteerRecord[] = [
  {
    PK: "VOL#harshit",
    SK: "META",
    id: "harshit",
    name: "Harshit",
    email: "harshit@example.com",
    vehicle: "Hatchback Car",
    zone: "South Delhi",
  },
  {
    PK: "VOL#prasanna",
    SK: "META",
    id: "prasanna",
    name: "Prasanna",
    email: "prasanna@example.com",
    vehicle: "SUV",
    zone: "Central Delhi",
  },
  {
    PK: "VOL#ananya",
    SK: "META",
    id: "ananya",
    name: "Ananya",
    email: "ananya@example.com",
    vehicle: "Scooter",
    zone: "North Delhi",
  },
];

async function main() {
  const allItems = [...bundles, ...shelters, ...volunteers];
  for (const item of allItems) {
    await ddb.send(
      new PutCommand({
        TableName: TABLE_NAME,
        Item: item,
      }),
    );
  }
  console.log(
    `Seeded ${bundles.length} bundles, ${shelters.length} shelters, ${volunteers.length} volunteers into ${TABLE_NAME}`,
  );
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
