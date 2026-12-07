import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDb } from '../server/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE_URL = 'https://lojamodelooqdi.lojaintegrada.com.br';
const MEDIA_ROOT = path.join(__dirname, '..', 'public', 'media', 'products');

function decodeHtml(str = '') {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function stripTags(html = '') {
  return decodeHtml(html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

function slugify(str = '') {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'geral';
}

function parsePriceToCents(raw) {
  if (!raw) return 0;
  const cleaned = String(raw).replace(/[^\d.,]/g, '');
  if (!cleaned) return 0;
  // Formato BR (1.234,56) vs US (449.90)
  let normalized = cleaned;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (cleaned.includes(',')) {
    normalized = cleaned.replace(',', '.');
  }
  const num = Number.parseFloat(normalized);
  return Number.isFinite(num) ? Math.round(num * 100) : 0;
}

async function fetchText(url) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'LojaModelo-Importer/1.0' }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} para ${url}`);
  return await res.text();
}

async function downloadImage(url, destFile) {
  if (fs.existsSync(destFile) && fs.statSync(destFile).size > 1000) {
    return true;
  }
  const res = await fetch(url, {
    headers: { 'User-Agent': 'LojaModelo-Importer/1.0' }
  });
  if (!res.ok) return false;
  const buf = Buffer.from(await res.arrayBuffer());
  fs.mkdirSync(path.dirname(destFile), { recursive: true });
  fs.writeFileSync(destFile, buf);
  return true;
}

function extractProductData(html, url) {
  const slug = url.replace(BASE_URL, '').replace(/^\/+|\/+$/g, '');

  const nameMatch = html.match(/<h1[^>]*class="[^"]*nome-produto[^"]*"[^>]*>([\s\S]*?)<\/h1>/i)
    || html.match(/<meta property="og:title" content="([^"]+)"/i);
  const name = stripTags(nameMatch?.[1] || slug);

  const skuMatch = html.match(/<span itemprop="sku">([^<]+)<\/span>/i);
  const sku = stripTags(skuMatch?.[1] || slug.toUpperCase());

  // Categoria via breadcrumbs
  let categoryName = 'Geral';
  const breadMatch = html.match(/class="breadcrumbs[\s\S]*?<\/div>/i);
  if (breadMatch) {
    const links = [...breadMatch[0].matchAll(/<a[^>]*>([\s\S]*?)<\/a>/gi)]
      .map((m) => stripTags(m[1]))
      .filter((t) => t && !/^in[ií]cio$/i.test(t));
    if (links.length > 0) {
      categoryName = links[links.length - 1];
    }
  }
  if (categoryName === 'Geral') {
    if (sku.includes('-ELE-') || /mouse|teclado|fone|headset|tablet/i.test(name)) {
      categoryName = 'Eletrônicos';
    } else if (sku.includes('-BRQ-') || /lego|barbie|nerf|carro|barco|rob[oô]|helic[oó]ptero/i.test(name)) {
      categoryName = 'Brinquedos';
    }
  }
  const categorySlug = slugify(categoryName);

  // Preços
  const sellAttr = html.match(/data-sell-price="([\d.,]+)"/i);
  const metaPrice = html.match(/<meta itemprop="price" content="([\d.,]+)"/i);
  const priceCents = parsePriceToCents(sellAttr?.[1] || metaPrice?.[1] || '0');

  const origMatch = html.match(/<s class="preco-venda[^"]*">([\s\S]*?)<\/s>/i);
  let originalPriceCents = parsePriceToCents(origMatch?.[1] || '0');
  if (originalPriceCents < priceCents) originalPriceCents = 0;

  // Estoque
  const stockMatch = html.match(/class="qtde_estoque">(\d+)<\/b>/i);
  const stock = stockMatch ? Number.parseInt(stockMatch[1], 10) : 10;

  // Descrição
  const descMatch = html.match(/<div[^>]*id="descricao"[^>]*itemprop="description"[^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/i)
    || html.match(/<div[^>]*id="descricao"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/i);
  let descriptionHtml = descMatch?.[1]?.trim() || '';
  const brandMatch = descriptionHtml.match(/Marca\s*\/\s*Fabricante<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/i);
  const brand = stripTags(brandMatch?.[1] || '') || name.split(' ')[0];

  const metaDescMatch = html.match(/<meta name="description" content="([^"]+)"/i);
  let shortDescription = decodeHtml(metaDescMatch?.[1] || '');
  if (!shortDescription && descriptionHtml) {
    shortDescription = stripTags(descriptionHtml).slice(0, 220);
  }
  // Remove menção à Loja Integrada caso exista
  shortDescription = shortDescription.replace(/⚠️[\s\S]*$/m, '').trim().slice(0, 260);

  // Fotos em alta resolução (2500x2500 preferencial)
  const productIdMatch = html.match(/name="produto_id" value="(\d+)"/i)
    || html.match(/\/produto\/(\d+)\//i);
  const liProductId = productIdMatch?.[1] || '';

  const imgRegex = liProductId
    ? new RegExp(`https://cdn\\.awsli\\.com\\.br/(?:2500x2500|1024x1024|800x800)/1971/1971149/produto/${liProductId}/[^"'\\s<>]+`, 'gi')
    : /https:\/\/cdn\.awsli\.com\.br\/(?:2500x2500|1024x1024|800x800)\/1971\/1971149\/produto\/\d+\/[^"'\s<>]+/gi;

  const rawImgs = [...(html.match(imgRegex) || [])];
  // Deduplicar pelo nome do arquivo (priorizando 2500x2500)
  const byFilename = new Map();
  for (const imgUrl of rawImgs) {
    const cleanUrl = imgUrl.replace(/\\+$/, '');
    const fileName = cleanUrl.split('/').pop();
    if (!fileName) continue;
    const prev = byFilename.get(fileName);
    if (!prev || cleanUrl.includes('/2500x2500/')) {
      byFilename.set(fileName, cleanUrl);
    }
  }
  const images = [...byFilename.values()];

  return {
    slug,
    sku,
    name,
    brand,
    categoryName,
    categorySlug,
    shortDescription,
    descriptionHtml,
    originalPriceCents,
    priceCents,
    stock,
    sourceUrl: url,
    images
  };
}

async function main() {
  const db = getDb();
  console.log('Lendo sitemap da Loja Integrada...');
  const productXml = await fetchText(`${BASE_URL}/sitemap/product-1.xml`);
  const urls = [...productXml.matchAll(/<loc>([^<]+)<\/loc>/gi)]
    .map((m) => m[1].trim())
    .filter((u) => u.startsWith(BASE_URL) && u !== BASE_URL);

  console.log(`Encontrados ${urls.length} produtos no sitemap.`);

  const upsertCat = db.prepare(`
    INSERT INTO categories (slug, name, description, sort_order)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(slug) DO UPDATE SET name = excluded.name
  `);

  const upsertProd = db.prepare(`
    INSERT INTO products (
      slug, sku, name, brand, category_slug, short_description, description_html,
      original_price_cents, price_cents, stock, weight_grams, height_cm, width_cm, length_cm,
      active, featured, source_url, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
    ON CONFLICT(slug) DO UPDATE SET
      sku = excluded.sku,
      name = excluded.name,
      brand = excluded.brand,
      category_slug = excluded.category_slug,
      short_description = excluded.short_description,
      description_html = excluded.description_html,
      original_price_cents = excluded.original_price_cents,
      price_cents = excluded.price_cents,
      stock = excluded.stock,
      source_url = excluded.source_url,
      updated_at = excluded.updated_at
  `);

  const delImages = db.prepare('DELETE FROM product_images WHERE product_id = ?');
  const insImage = db.prepare(`
    INSERT INTO product_images (product_id, url, local_path, source_url, sort_order)
    VALUES (?, ?, ?, ?, ?)
  `);

  let imported = 0;
  let downloadedImgs = 0;

  for (let idx = 0; idx < urls.length; idx++) {
    const url = urls[idx];
    try {
      const html = await fetchText(url);
      const data = extractProductData(html, url);
      if (!data.priceCents) {
        console.warn(`  [pular] Sem preço: ${url}`);
        continue;
      }

      const catOrder = data.categorySlug === 'eletronicos' ? 1 : data.categorySlug === 'brinquedos' ? 2 : 9;
      upsertCat.run(data.categorySlug, data.categoryName, `Produtos de ${data.categoryName} (Loja Modelo)`, catOrder);

      // Peso/dimensões simulados por categoria (para cotação de frete demo)
      const weight = data.categorySlug === 'eletronicos' ? 450 : 650;
      const now = Date.now();
      const featured = idx < 8 ? 1 : 0;

      upsertProd.run(
        data.slug,
        data.sku,
        data.name,
        data.brand,
        data.categorySlug,
        data.shortDescription,
        data.descriptionHtml,
        data.originalPriceCents,
        data.priceCents,
        data.stock,
        weight, 12, 20, 26,
        featured,
        data.sourceUrl,
        now,
        now
      );

      const prodRow = db.prepare('SELECT id FROM products WHERE slug = ?').get(data.slug);
      if (prodRow && data.images.length > 0) {
        delImages.run(prodRow.id);
        for (let i = 0; i < data.images.length; i++) {
          const imgUrl = data.images[i];
          const extMatch = imgUrl.match(/\.(jpg|jpeg|png|webp)(?:\?|$)/i);
          const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';
          const relLocal = `/media/products/${data.slug}/img_${i + 1}.${ext}`;
          const absLocal = path.join(MEDIA_ROOT, data.slug, `img_${i + 1}.${ext}`);
          const ok = await downloadImage(imgUrl, absLocal);
          if (ok) {
            downloadedImgs++;
            insImage.run(prodRow.id, relLocal, absLocal, imgUrl, i);
          } else {
            insImage.run(prodRow.id, imgUrl, '', imgUrl, i);
          }
        }
      }

      imported++;
      if (imported % 10 === 0 || idx === urls.length - 1) {
        console.log(`  Progresso: ${imported}/${urls.length} produtos (${downloadedImgs} imagens locais)`);
      }
    } catch (err) {
      console.error(`  [erro] ${url}: ${err.message}`);
    }
  }

  console.log(`\nConcluído! ${imported} produtos importados e ${downloadedImgs} imagens salvas localmente.`);
}

main().catch((err) => {
  console.error('Falha na importação:', err);
  process.exit(1);
});
