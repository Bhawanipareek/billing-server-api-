import bcrypt from 'bcryptjs';
import { UserRole, OutletType, BusinessStatus, OutletStatus, TableStatus, RoomStatus } from '@hotel-pos/shared-types';
import { verifySupabaseConnection } from '../db/supabase.js';
import { BusinessModel } from '../models/Business.js';
import { OutletModel } from '../models/Outlet.js';
import { UserModel, MasterUserModel } from '../models/User.js';
import { runWithTenantContext } from '../db/tenant-manager.js';
import { CategoryModel } from '../models/Category.js';
import { MenuItemModel } from '../models/MenuItem.js';
import { FloorModel } from '../models/Floor.js';
import { TableModel } from '../models/Table.js';
import { RoomTypeModel } from '../models/RoomType.js';
import { RoomModel } from '../models/Room.js';
import { PlanModel } from '../models/Plan.js';
import { PlanService } from '../modules/plan/plan.service.js';

export async function connectWithFallback() {
  await verifySupabaseConnection();
  console.log('Connected to Supabase PostgreSQL.');
}

export async function seedDatabase() {
  console.log('--- Starting Supabase Database Seeding ---');
  await connectWithFallback();

  // Clear existing collections if running in dev/test
  await BusinessModel.deleteMany({});
  await OutletModel.deleteMany({});
  await UserModel.deleteMany({});
  await CategoryModel.deleteMany({});
  await MenuItemModel.deleteMany({});
  await FloorModel.deleteMany({});
  await TableModel.deleteMany({});
  await RoomTypeModel.deleteMany({});
  await RoomModel.deleteMany({});
  await PlanModel.deleteMany({});

  await PlanService.seedDefaults();
  console.log('Seeded Subscription Plans (Starter, Pro, Enterprise)');
  const enterprisePlan = await PlanModel.findOne({ code: 'ENTERPRISE' });

  const defaultPassword = 'Password@123';
  const passwordHash = await bcrypt.hash(defaultPassword, 10);

  // 1. Create Super Admin
  const superAdmin = await MasterUserModel.create({
    username: 'superadmin',
    name: 'Platform Super Admin',
    email: 'admin@platform.com',
    phone: '+919876543210',
    passwordHash,
    role: UserRole.SUPER_ADMIN,
    customPermissions: [],
    status: 'ACTIVE',
  });
  console.log('Created Super Admin:', superAdmin.username, superAdmin.email);

  // 2. Create Demo Business
  const business = await BusinessModel.create({
    name: 'The Royal Feast Hospitality',
    legalName: 'Royal Feast Hotels & Restaurants Pvt Ltd',
    taxIdentifier: '08AAAAA0000A1Z5',
    contactEmail: 'contact@royalfeast.com',
    contactPhone: '+919876500001',
    subscription: {
      plan: 'ENTERPRISE',
      status: 'ACTIVE',
      features: enterprisePlan?.features || [],
      maxOutlets: enterprisePlan?.maxOutlets ?? 999,
      maxStaff: enterprisePlan?.maxStaff ?? 999,
    },
    status: BusinessStatus.ACTIVE,
  });
  console.log('Created Business:', business.name);

  // 3. Create Business Owner
  const owner = await MasterUserModel.create({
    businessId: business._id,
    username: 'owner',
    name: 'Rajesh Sharma',
    email: 'owner@royalfeast.com',
    phone: '+919876500002',
    passwordHash,
    role: UserRole.BUSINESS_OWNER,
    customPermissions: [],
    status: 'ACTIVE',
  });
  console.log('Created Owner:', owner.username, owner.email);

  const tenantSeeded = await runWithTenantContext(business._id.toString(), async () => {
    const createStaff = async (data: any) => {
      return MasterUserModel.create(data);
    };

    // 4. Create Outlet 1: Jaipur Main Branch (Restaurant + Bar)
    const outletJaipur = await OutletModel.create({
    businessId: business._id,
    name: 'Royal Feast Jaipur Main Branch',
    code: 'JPR-01',
    type: OutletType.RESTAURANT,
    address: {
      street: '42, MI Road, C-Scheme',
      city: 'Jaipur',
      state: 'Rajasthan',
      postalCode: '302001',
      country: 'India',
    },
    phone: '+911412345678',
    email: 'jaipur@royalfeast.com',
    timezone: 'Asia/Kolkata',
    currency: 'INR',
    taxSettings: {
      isTaxInclusive: false,
      defaultTaxRate: 5,
      taxId: '08AAAAA0000A1Z5',
    },
    invoiceSettings: {
      prefix: 'RF-JPR',
      nextNumber: 1001,
      receiptFooter: 'Thank you for dining at Royal Feast Jaipur!',
    },
    serviceChargeSettings: {
      enabled: false,
      rate: 0,
    },
    status: OutletStatus.ACTIVE,
  });
  console.log('Created Outlet 1:', outletJaipur.name);

  // 5. Create Outlet 2: Udaipur Lakeview Resort (Hotel + Restaurant)
  const outletUdaipur = await OutletModel.create({
    businessId: business._id,
    name: 'Royal Lakeview Resort Udaipur',
    code: 'UDR-01',
    type: OutletType.HOTEL,
    address: {
      street: '15, Lake Palace Road',
      city: 'Udaipur',
      state: 'Rajasthan',
      postalCode: '313001',
      country: 'India',
    },
    phone: '+912942345678',
    email: 'udaipur@royalfeast.com',
    timezone: 'Asia/Kolkata',
    currency: 'INR',
    taxSettings: {
      isTaxInclusive: false,
      defaultTaxRate: 12,
      taxId: '08AAAAA0000A1Z5',
    },
    invoiceSettings: {
      prefix: 'RF-UDR',
      nextNumber: 2001,
      receiptFooter: 'Thank you for staying at Royal Lakeview Resort!',
    },
    serviceChargeSettings: {
      enabled: true,
      rate: 5,
    },
    status: OutletStatus.ACTIVE,
  });
  console.log('Created Outlet 2:', outletUdaipur.name);

  // 6. Create Staff for Outlet 1
  const manager = await createStaff({
    businessId: business._id,
    outletIds: [outletJaipur._id],
    username: 'manager',
    name: 'Vikram Singh',
    email: 'manager.jpr@royalfeast.com',
    phone: '+919876500003',
    passwordHash,
    role: UserRole.OUTLET_MANAGER,
    customPermissions: [],
    status: 'ACTIVE',
  });

  const cashier = await createStaff({
    businessId: business._id,
    outletIds: [outletJaipur._id],
    username: 'cashier',
    name: 'Aakash Verma',
    email: 'cashier.jpr@royalfeast.com',
    phone: '+919876500004',
    passwordHash,
    role: UserRole.CASHIER,
    customPermissions: [],
    status: 'ACTIVE',
  });

  const waiter = await createStaff({
    businessId: business._id,
    outletIds: [outletJaipur._id],
    username: 'waiter',
    name: 'Ramesh Kumar',
    email: 'waiter.jpr@royalfeast.com',
    phone: '+919876500005',
    passwordHash,
    role: UserRole.WAITER,
    customPermissions: [],
    status: 'ACTIVE',
  });

  const kitchen = await createStaff({
    businessId: business._id,
    outletIds: [outletJaipur._id],
    username: 'kitchen',
    name: 'Chef Sanjeev',
    email: 'chef.jpr@royalfeast.com',
    phone: '+919876500006',
    passwordHash,
    role: UserRole.KITCHEN_STAFF,
    customPermissions: [],
    status: 'ACTIVE',
  });

  const rider1 = await createStaff({
    businessId: business._id,
    outletIds: [outletJaipur._id],
    username: 'rider1',
    name: 'Vikram Rider',
    email: 'rider.vikram@royalfeast.com',
    phone: '+919876500007',
    passwordHash,
    role: UserRole.DELIVERY_BOY,
    customPermissions: [],
    status: 'ACTIVE',
    deliveryStatus: 'AVAILABLE',
  });

  const rider2 = await createStaff({
    businessId: business._id,
    outletIds: [outletJaipur._id],
    username: 'rider2',
    name: 'Rahul Delivery',
    email: 'rider.rahul@royalfeast.com',
    phone: '+919876500008',
    passwordHash,
    role: UserRole.DELIVERY_BOY,
    customPermissions: [],
    status: 'ACTIVE',
    deliveryStatus: 'AVAILABLE',
  });

  console.log('Created Staff: Manager, Cashier, Waiter, Kitchen Staff, Delivery Riders');

  // 7. Create Floors for Jaipur Outlet
  const floorMain = await FloorModel.create({
    businessId: business._id,
    outletId: outletJaipur._id,
    name: 'Ground Floor Dining',
    sortOrder: 1,
  });

  const floorRooftop = await FloorModel.create({
    businessId: business._id,
    outletId: outletJaipur._id,
    name: 'Rooftop Terrace',
    sortOrder: 2,
  });

  // 8. Create Tables for Jaipur Outlet
  const tables = await TableModel.create([
    {
      businessId: business._id,
      outletId: outletJaipur._id,
      floorId: floorMain._id,
      tableNumber: 'T-01',
      capacity: 4,
      status: TableStatus.AVAILABLE,
    },
    {
      businessId: business._id,
      outletId: outletJaipur._id,
      floorId: floorMain._id,
      tableNumber: 'T-02',
      capacity: 2,
      status: TableStatus.AVAILABLE,
    },
    {
      businessId: business._id,
      outletId: outletJaipur._id,
      floorId: floorMain._id,
      tableNumber: 'T-03',
      capacity: 6,
      status: TableStatus.AVAILABLE,
    },
    {
      businessId: business._id,
      outletId: outletJaipur._id,
      floorId: floorMain._id,
      tableNumber: 'T-04',
      capacity: 4,
      status: TableStatus.AVAILABLE,
    },
    {
      businessId: business._id,
      outletId: outletJaipur._id,
      floorId: floorRooftop._id,
      tableNumber: 'RT-01',
      capacity: 4,
      status: TableStatus.AVAILABLE,
    },
    {
      businessId: business._id,
      outletId: outletJaipur._id,
      floorId: floorRooftop._id,
      tableNumber: 'RT-02',
      capacity: 8,
      status: TableStatus.AVAILABLE,
    },
  ]);
  console.log(`Created ${tables.length} Dine-In Tables across 2 Floors`);

  // 9. Create Categories for Jaipur Outlet
  const catStarters = await CategoryModel.create({
    businessId: business._id,
    outletId: outletJaipur._id,
    name: 'Starters & Appetizers',
    description: 'Tandoori delicacies and finger foods',
    sortOrder: 1,
    isActive: true,
  });

  const catMain = await CategoryModel.create({
    businessId: business._id,
    outletId: outletJaipur._id,
    name: 'Main Course Curries',
    description: 'Authentic royal gravies and dal',
    sortOrder: 2,
    isActive: true,
  });

  const catBreads = await CategoryModel.create({
    businessId: business._id,
    outletId: outletJaipur._id,
    name: 'Breads & Rice',
    description: 'Fresh tandoor breads and fragrant basmati rice',
    sortOrder: 3,
    isActive: true,
  });

  const catBeverages = await CategoryModel.create({
    businessId: business._id,
    outletId: outletJaipur._id,
    name: 'Beverages & Mocktails',
    description: 'Chai, cold coffee, juices and shakes',
    sortOrder: 4,
    isActive: true,
  });

  const catDesserts = await CategoryModel.create({
    businessId: business._id,
    outletId: outletJaipur._id,
    name: 'Royal Desserts',
    description: 'Traditional sweets and ice creams',
    sortOrder: 5,
    isActive: true,
  });

  // 10. Create Menu Items for Jaipur Outlet
  const menuItems = await MenuItemModel.create([
    {
      businessId: business._id,
      outletId: outletJaipur._id,
      categoryId: catStarters._id,
      name: 'Paneer Tikka Sunhari',
      price: 28000, // ₹280.00
      taxRate: 5,
      dietary: 'VEG',
      image: 'https://res.cloudinary.com/kxjabxoj/image/upload/v1798651018/billing_server/menu/paneer-tikka-sunhari.jpg',
      description: 'Cottage cheese cubes marinated in tandoori spices and char-grilled',
      isAvailable: true,
      variants: [],
      addons: [],
    },
    {
      businessId: business._id,
      outletId: outletJaipur._id,
      categoryId: catStarters._id,
      name: 'Crispy Salt & Pepper Baby Corn',
      price: 24000, // ₹240.00
      taxRate: 5,
      dietary: 'VEG',
      image: 'https://res.cloudinary.com/kxjabxoj/image/upload/v1798651020/billing_server/menu/crispy-salt-pepper-baby-corn.jpg',
      description: 'Crispy golden baby corn tossed in cracked pepper, herbs, and garlic',
      isAvailable: true,
      variants: [],
      addons: [],
    },
    {
      businessId: business._id,
      outletId: outletJaipur._id,
      categoryId: catMain._id,
      name: 'Paneer Butter Masala',
      price: 32000, // ₹320.00
      taxRate: 5,
      dietary: 'VEG',
      image: 'https://res.cloudinary.com/kxjabxoj/image/upload/v1798651024/billing_server/menu/paneer-butter-masala.jpg',
      description: 'Rich tomato cashew gravy with fresh paneer and house churned butter',
      isAvailable: true,
      variants: [],
      addons: [],
    },
    {
      businessId: business._id,
      outletId: outletJaipur._id,
      categoryId: catMain._id,
      name: 'Dal Makhani Bukhara',
      price: 29000, // ₹290.00
      taxRate: 5,
      dietary: 'VEG',
      image: 'https://res.cloudinary.com/kxjabxoj/image/upload/v1798651025/billing_server/menu/dal-makhani-bukhara.jpg',
      description: 'Slow simmered black lentils cooked overnight with cream and butter',
      isAvailable: true,
      variants: [],
      addons: [],
    },
    {
      businessId: business._id,
      outletId: outletJaipur._id,
      categoryId: catBreads._id,
      name: 'Garlic Butter Naan',
      price: 7000, // ₹70.00
      taxRate: 5,
      dietary: 'VEG',
      image: 'https://res.cloudinary.com/kxjabxoj/image/upload/v1798651027/billing_server/menu/garlic-butter-naan.jpg',
      description: 'Tandoor leavened bread layered with roasted garlic and melted butter',
      isAvailable: true,
      variants: [],
      addons: [],
    },
    {
      businessId: business._id,
      outletId: outletJaipur._id,
      categoryId: catBreads._id,
      name: 'Steamed Jeera Basmati Rice',
      price: 15000, // ₹150.00
      taxRate: 5,
      dietary: 'VEG',
      image: 'https://res.cloudinary.com/kxjabxoj/image/upload/v1798651028/billing_server/menu/steamed-jeera-basmati-rice.jpg',
      description: 'Aromatic long grain basmati rice tempered with roasted cumin seeds',
      isAvailable: true,
      variants: [],
      addons: [],
    },
    {
      businessId: business._id,
      outletId: outletJaipur._id,
      categoryId: catBeverages._id,
      name: 'Royal Kesariya Masala Chai',
      price: 6000, // ₹60.00
      taxRate: 5,
      dietary: 'VEG',
      image: 'https://res.cloudinary.com/kxjabxoj/image/upload/v1798651030/billing_server/menu/royal-kesariya-masala-chai.jpg',
      description: 'Hand-brewed tea infused with green cardamom, saffron, and cloves',
      isAvailable: true,
      variants: [],
      addons: [],
    },
    {
      businessId: business._id,
      outletId: outletJaipur._id,
      categoryId: catBeverages._id,
      name: 'Cold Coffee with Vanilla Ice Cream',
      price: 16000, // ₹160.00
      taxRate: 5,
      dietary: 'VEG',
      image: 'https://res.cloudinary.com/kxjabxoj/image/upload/v1798651031/billing_server/menu/cold-coffee-with-vanilla-ice-cream.jpg',
      description: 'Blended espresso thick shake topped with a scoop of vanilla cream',
      isAvailable: true,
      variants: [],
      addons: [],
    },
    {
      businessId: business._id,
      outletId: outletJaipur._id,
      categoryId: catDesserts._id,
      name: 'Gulab Jamun (2 Pieces)',
      price: 12000, // ₹120.00
      taxRate: 5,
      dietary: 'VEG',
      image: 'https://res.cloudinary.com/kxjabxoj/image/upload/v1798651033/billing_server/menu/gulab-jamun-2-pieces.jpg',
      description: 'Soft warm khoya dumplings soaked in rose cardamom sugar syrup',
      isAvailable: true,
      variants: [],
      addons: [],
    },
  ]);
  console.log(`Created ${menuItems.length} Menu Items across 5 Categories`);

  // 11. Create Room Types for Udaipur Resort
  const suiteDeluxe = await RoomTypeModel.create({
    businessId: business._id,
    outletId: outletUdaipur._id,
    name: 'Deluxe Lake View Suite',
    description: 'Spacious suite with panoramic views of Lake Pichola and king size bed',
    basePrice: 450000, // ₹4,500.00 per night
    maxOccupancy: 2,
    amenities: ['WiFi', 'Air Conditioning', 'King Bed', 'Lake View Balcony', 'Mini Bar'],
  });

  const suiteRoyal = await RoomTypeModel.create({
    businessId: business._id,
    outletId: outletUdaipur._id,
    name: 'Royal Heritage Villa',
    description: 'Private 2-bedroom luxury villa with private plunge pool and garden courtyard',
    basePrice: 950000, // ₹9,500.00 per night
    maxOccupancy: 4,
    amenities: ['WiFi', 'Air Conditioning', 'Private Plunge Pool', 'Jacuzzi', 'Breakfast Buffet', 'Butler Service'],
  });

  // 12. Create Rooms for Udaipur Resort
  const rooms = await RoomModel.create([
    {
      businessId: business._id,
      outletId: outletUdaipur._id,
      roomTypeId: suiteDeluxe._id,
      roomNumber: '101',
      floor: 1,
      status: RoomStatus.AVAILABLE,
    },
    {
      businessId: business._id,
      outletId: outletUdaipur._id,
      roomTypeId: suiteDeluxe._id,
      roomNumber: '102',
      floor: 1,
      status: RoomStatus.AVAILABLE,
    },
    {
      businessId: business._id,
      outletId: outletUdaipur._id,
      roomTypeId: suiteRoyal._id,
      roomNumber: '201',
      floor: 2,
      status: RoomStatus.AVAILABLE,
    },
    {
      businessId: business._id,
      outletId: outletUdaipur._id,
      roomTypeId: suiteRoyal._id,
      roomNumber: '202',
      floor: 2,
      status: RoomStatus.AVAILABLE,
    },
  ]);
  console.log(`Created ${rooms.length} Hotel Rooms across 2 Room Types`);
    return {
      outletJaipur,
      outletUdaipur,
      manager,
      cashier,
      waiter,
      kitchen,
    };
  });

  console.log('--- Database Seeding Complete ---');

  return {
    superAdmin,
    business,
    owner,
    ...tenantSeeded,
  };
}

// Allow direct execution
if (process.argv[1]?.endsWith('seed.ts') || process.argv[1]?.endsWith('seed.js')) {
  seedDatabase()
    .then(async () => {
      console.log('Supabase seed finished successfully.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
