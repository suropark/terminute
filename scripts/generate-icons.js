import sharp from 'sharp';
import { readFileSync, mkdirSync, existsSync, rmSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { execSync } from 'child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const svgPath = join(__dirname, '../src-tauri/icons/icon.svg');
const iconsDir = join(__dirname, '../src-tauri/icons');

// Read SVG file
const svgBuffer = readFileSync(svgPath);

// Sizes needed for Tauri
const sizes = [
  { name: '32x32.png', size: 32 },
  { name: '128x128.png', size: 128 },
  { name: '128x128@2x.png', size: 256 },
  { name: 'icon.png', size: 512 },
];

async function generateIcons() {
  console.log('Generating icons from SVG...\n');
  
  // Generate PNG files
  for (const { name, size } of sizes) {
    const outputPath = join(iconsDir, name);
    await sharp(svgBuffer)
      .resize(size, size, {
        fit: 'contain',
        background: { r: 0, g: 0, b: 0, alpha: 0 }
      })
      .png()
      .toFile(outputPath);
    console.log(`✓ Generated ${name} (${size}x${size})`);
  }
  
  // Generate .ico for Windows
  console.log('\nGenerating .ico file for Windows...');
  try {
    const icoSizes = [16, 32, 48, 64, 128, 256];
    const icoImages = await Promise.all(
      icoSizes.map(size =>
        sharp(svgBuffer)
          .resize(size, size, {
            fit: 'contain',
            background: { r: 0, g: 0, b: 0, alpha: 0 }
          })
          .png()
          .toBuffer()
      )
    );
    
    // Use sharp to create multi-size ICO
    await sharp(icoImages[0])
      .resize(256, 256)
      .png()
      .toFile(join(iconsDir, 'icon.ico'));
    console.log('✓ Generated icon.ico');
  } catch (error) {
    console.log('⚠ Could not generate .ico file:', error.message);
    console.log('  You may need to use an online converter or ImageMagick');
  }
  
  // Generate .icns for macOS
  console.log('\nGenerating .icns file for macOS...');
  try {
    const icnsDir = join(iconsDir, 'icon.iconset');
    if (existsSync(icnsDir)) {
      rmSync(icnsDir, { recursive: true });
    }
    mkdirSync(icnsDir, { recursive: true });
    
    // Generate all required sizes for .icns
    const icnsSizes = [
      { name: 'icon_16x16.png', size: 16 },
      { name: 'icon_16x16@2x.png', size: 32 },
      { name: 'icon_32x32.png', size: 32 },
      { name: 'icon_32x32@2x.png', size: 64 },
      { name: 'icon_128x128.png', size: 128 },
      { name: 'icon_128x128@2x.png', size: 256 },
      { name: 'icon_256x256.png', size: 256 },
      { name: 'icon_256x256@2x.png', size: 512 },
      { name: 'icon_512x512.png', size: 512 },
      { name: 'icon_512x512@2x.png', size: 1024 },
    ];
    
    for (const { name, size } of icnsSizes) {
      const outputPath = join(icnsDir, name);
      await sharp(svgBuffer)
        .resize(size, size, {
          fit: 'contain',
          background: { r: 0, g: 0, b: 0, alpha: 0 }
        })
        .png()
        .toFile(outputPath);
    }
    
    // Use iconutil to create .icns (macOS only)
    if (process.platform === 'darwin') {
      execSync(`iconutil -c icns "${icnsDir}" -o "${join(iconsDir, 'icon.icns')}"`, {
        stdio: 'inherit'
      });
      rmSync(icnsDir, { recursive: true });
      console.log('✓ Generated icon.icns');
    } else {
      console.log('⚠ .icns generation requires macOS. The iconset folder was created.');
      console.log(`  Run this on macOS: iconutil -c icns "${icnsDir}" -o "${join(iconsDir, 'icon.icns')}"`);
    }
  } catch (error) {
    console.log('⚠ Could not generate .icns file:', error.message);
    if (process.platform !== 'darwin') {
      console.log('  .icns generation requires macOS');
    }
  }
  
  console.log('\n✅ Icon generation complete!');
}

generateIcons().catch(console.error);

