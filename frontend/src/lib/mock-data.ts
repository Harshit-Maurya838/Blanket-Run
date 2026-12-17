import type { Bundle, Shelter, Volunteer } from "./types";

export const VOLUNTEERS: Volunteer[] = [
  { id: "harshit", name: "Harshit", vehicle: "Hatchback Car", zone: "South Delhi" },
  { id: "prasanna", name: "Prasanna", vehicle: "SUV", zone: "Central Delhi" },
  { id: "ananya", name: "Ananya", vehicle: "Scooter", zone: "North Delhi" },
];

export function createInitialMockBundles(): Bundle[] {
  const now = Date.now();
  return [
    {
      id: "101",
      items: "40 Wool Blankets",
      qty: 40,
      pointName: "Hauz Khas Collection Hub",
      zone: "South Delhi",
      status: "AVAILABLE",
      updatedAt: now,
    },
    {
      id: "102",
      items: "25 Puffer Jackets",
      qty: 25,
      pointName: "Saket Community Center",
      zone: "South Delhi",
      status: "AVAILABLE",
      updatedAt: now,
    },
    {
      id: "103",
      items: "30 Kids Winter Kits",
      qty: 30,
      pointName: "Connaught Place Dropoff",
      zone: "Central Delhi",
      status: "AVAILABLE",
      updatedAt: now,
    },
    {
      id: "104",
      items: "50 Thermal Blankets",
      qty: 50,
      pointName: "Kashmere Gate Depot",
      zone: "North Delhi",
      status: "LOCKED",
      claimedBy: "ananya",
      claimExpiresAt: now + 42 * 60 * 1000,
      updatedAt: now,
    },
    {
      id: "105",
      items: "20 Heavy Quilts",
      qty: 20,
      pointName: "Mayur Vihar Phase 1 Hub",
      zone: "East Delhi",
      status: "AVAILABLE",
      updatedAt: now,
    },
    {
      id: "106",
      items: "35 Fleece Hoodies",
      qty: 35,
      pointName: "Rajouri Garden Store",
      zone: "West Delhi",
      status: "AVAILABLE",
      updatedAt: now,
    },
    {
      id: "107",
      items: "18 Kids Sweaters & Caps",
      qty: 18,
      pointName: "Lajpat Nagar Relief Point",
      zone: "South Delhi",
      status: "PICKED_UP",
      claimedBy: "prasanna",
      updatedAt: now,
    },
    {
      id: "108",
      items: "45 Emergency Foil & Wool Blankets",
      qty: 45,
      pointName: "Nizamuddin Station Point",
      zone: "Central Delhi",
      status: "AVAILABLE",
      updatedAt: now,
    },
  ];
}

export function createInitialMockShelters(): Shelter[] {
  const now = Date.now();
  return [
    {
      id: "s1",
      name: "AIIMS Night Shelter",
      zone: "South Delhi",
      stock: { blankets: 18, jackets: 12, kidsWear: 8 },
      threshold: { blankets: 15, jackets: 10, kidsWear: 5 },
      updatedAt: now,
    },
    {
      id: "s2",
      name: "Yamuna Pushta Rain Basera",
      zone: "Central Delhi",
      stock: { blankets: 24, jackets: 14, kidsWear: 10 },
      threshold: { blankets: 20, jackets: 10, kidsWear: 8 },
      updatedAt: now,
    },
    {
      id: "s3",
      name: "Kashmere Gate Shelter #4",
      zone: "North Delhi",
      stock: { blankets: 22, jackets: 9, kidsWear: 6 },
      threshold: { blankets: 15, jackets: 8, kidsWear: 5 },
      updatedAt: now,
    },
    {
      id: "s4",
      name: "Anand Vihar Transit Shelter",
      zone: "East Delhi",
      stock: { blankets: 16, jackets: 11, kidsWear: 7 },
      threshold: { blankets: 12, jackets: 8, kidsWear: 5 },
      updatedAt: now,
    },
  ];
}
