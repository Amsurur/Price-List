import { dataSource } from './data-source';
import { Product } from './entities/product.entity';
import { StudentCode } from './entities/student-code.entity';

// Sample catalogue + example codes so development screens aren't empty.
// Idempotent: clears products and student_codes, then re-inserts. Run: npm run db:seed.

const products: Partial<Product>[] = [
  {
    name: 'Design Laptop — Core i7',
    description: '15" laptop tuned for design work: fast CPU, crisp display.',
    category: 'Laptops',
    brand: 'Lenovo',
    colors: [
      { name: 'Серый', hex: '#5B6070', extraPrice: 0, images: [] },
      {
        name: 'Серебристый',
        hex: '#C9CCD3',
        extraPrice: 5000,
        images: [],
        stock: 2,
      },
      { name: 'Синий', hex: '#2B4C8C', extraPrice: 5000, images: [], stock: 0 },
    ],
    audience: ['Для дизайна', 'Для учёбы', 'Для монтажа видео'],
    configs: [
      { label: '16 ГБ / 512 ГБ', extraPrice: 0 },
      { label: '32 ГБ / 1 ТБ', extraPrice: 25000 },
    ],
    specs: [
      { label: 'Процессор', value: 'Intel Core i7-13700H' },
      { label: 'Экран', value: '15.6″ IPS, 2560×1600' },
      { label: 'Вес', value: '1.8 кг' },
    ],
    tags: ['laptop', 'design', 'i7'],
    priceUsdCents: 120000,
    stock: 6,
  },
  {
    name: 'Student Laptop — Core i5',
    description: 'Reliable everyday laptop for coursework and browsing.',
    category: 'Laptops',
    brand: 'HP',
    salePercent: 5,
    audience: ['Для учёбы', 'Для офиса'],
    specs: [
      { label: 'Процессор', value: 'Intel Core i5-1335U' },
      { label: 'Память', value: '8 ГБ' },
    ],
    tags: ['laptop', 'student', 'i5'],
    priceUsdCents: 75000,
    stock: 2,
  },
  {
    name: 'Creator Desktop PC',
    description: 'Tower PC with a dedicated GPU for 3D and video.',
    category: 'Desktops',
    tags: ['desktop', 'pc', 'gpu'],
    priceUsdCents: 150000,
    stock: 3,
  },
  {
    name: '27" 4K Monitor',
    description: 'Colour-accurate 4K panel, great for a second screen.',
    category: 'Monitors',
    brand: 'Dell',
    tags: ['monitor', '4k', 'display'],
    priceUsdCents: 42000,
    stock: 10,
  },
  {
    name: 'Colour Laser Printer',
    description: 'Fast colour laser printer for a small studio.',
    category: 'Printers',
    brand: 'HP',
    tags: ['printer', 'laser', 'colour'],
    priceUsdCents: 32000,
    stock: 0,
  },
  {
    name: 'Mechanical Keyboard',
    description: 'Compact mechanical keyboard, tactile switches.',
    category: 'Accessories',
    brand: 'Logitech',
    tags: ['keyboard', 'accessory'],
    priceUsdCents: 9000,
    stock: 25,
  },
];

const codes: Partial<StudentCode>[] = [
  {
    code: 'SOFT-7K2Q',
    studentName: 'Standard student',
    note: 'Gets the student discount from Настройки.',
  },
  {
    code: 'SOFT-VIP1',
    studentName: 'Ali (top student)',
    note: 'Another active code.',
  },
  {
    code: 'SOFT-OFF0',
    studentName: 'Disabled example',
    active: false,
    note: 'Toggled off to test rejection.',
  },
];

async function run() {
  await dataSource.initialize();
  try {
    const productRepo = dataSource.getRepository(Product);
    const codeRepo = dataSource.getRepository(StudentCode);

    // Clear so re-seeding stays clean (reservations reference these; none in dev yet).
    await dataSource.query(
      'TRUNCATE TABLE reservations, student_codes, products RESTART IDENTITY CASCADE',
    );

    await productRepo.save(productRepo.create(products));
    await codeRepo.save(codeRepo.create(codes));

    console.log(
      `Seeded ${products.length} products and ${codes.length} codes.`,
    );
  } finally {
    await dataSource.destroy();
  }
}

run().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
