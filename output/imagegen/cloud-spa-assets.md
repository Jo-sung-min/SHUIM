# 구름미그린 온천 생성 이미지

## 구름 아래 야경과 운해 v3

내장 GPT Image로 수직 항공 야경과 운해를 각각 생성했습니다. 두 그림 모두 원본 해상도를 유지해 WebP로 저장했습니다. 공용 공간 목록의 [썸네일](https://cdn.sorow.co.kr/cloudspa/art/cloud-overlook-card-v3.webp)은 이 두 이미지를 사용한 게임 화면을 하늘품 온천 끝에서 촬영한 것입니다.

[야경](https://cdn.sorow.co.kr/cloudspa/art/city-orbital-v3.webp)은 1254×1254 픽셀입니다. 920m 아래 한 수평면에 놓고, 월드 좌표에 고정된 불빛 중 밝은 부분만 시간에 따라 반짝입니다. 106m와 256m 아래에서 흐르는 구름이 도시 위를 천천히 지납니다.

### 야경 생성 프롬프트

> Square full-bleed 1:1 game environment texture. Ultra-detailed fine-grained night satellite photograph of an immense fictional Korean metropolis looking STRAIGHT DOWN AT NADIR from extremely high above the entire metropolitan area, 20 km across the frame. True orthographic planar bird's eye satellite imagery, every point in the image viewed exactly vertically, same scale across all edges. Only a luminous network of lights on a nearly black midnight-indigo landscape. Thousands upon thousands of tiny sharp warm gold and soft apricot pinpoints and some clusters of cool pearl-white lights in small irregular urban blocks, thin gently curving interconnected amber filaments of highways, patches of unlit parks and dark foothills. One dark slender sinuous river with several delicate illuminated bridges wanders diagonally near the center. Varied closely spaced lively neighborhoods throughout, detailed all the way to all four edges. Realistic organic combinations of winding streets, irregular grids at many different angles, tiny pockets of jewel like light, delicate pools of atmospheric glow in dense areas, luminous yet tranquil, like gazing down from a night flight at a sea of stars. No visible height whatsoever. All individual buildings are much too small to resolve. NO recognizable structures, no skyscrapers or sides of buildings, no skyline, no oblique view, no forced perspective, no horizon, no sky, no stars in sky, no clouds, no fog, no lens flares, no borders, no text, no graphic overlays or labels. This is a perfectly flat photoreal satellite light map to place far beneath a floating island in a night game. Highest possible native resolution and finest point detail.

[운해](https://cdn.sorow.co.kr/cloudspa/art/sea-of-clouds-v3.webp)는 2172×724 픽셀입니다. 하늘과 수면에 같은 파노라마를 투영하고 낮과 노을, 밤의 색을 실시간으로 조절합니다.

### 운해 생성 프롬프트

> Generate an ultra-wide 3:1 cinematic seamless horizontal panorama texture for a high-end 3D game sky. Entire image shows the view from a serene floating sanctuary ABOVE a vast ocean of clouds in blue hour. Full-frame landscape of incredibly beautiful luminous SILVER CUMULUS CLOUDS, volumetric, billowing soft and airy. Camera horizontal, a distant level horizon centered vertically at 50%. Broad horizontal layers of huge feathery banks, detailed sculptural edges and little cottonlike wisps, many smaller clouds receding thousands of feet into a serene endless blue haze, glancing warm peach pearly gold rim light on their upper edges from a hidden light source and lavender shadows, rich periwinkle, midnight blue and warm pink on the horizon. Some majestic towers of cloud to both sides. In the center they open to a luminous distant vista. TOP THIRD must fade smoothly up to clear darker deep blue-indigo sky for blending, BOTTOM THIRD is nearer blue shadowed soft foamy clouds seen from above, with some softly shaped gaps in deep shadow. Detailed, breathtaking dreamlike atmospheric depth, realistic cinematic fantasy matte painting, photographic softness, graceful and serene. The left and right edges must match each other in brightness and cloud height to wrap around as a game panorama. No floor or ground, no people, no sun or moon disc, no stars, no planes, NO architecture, no city, no mountains, no water or actual ocean, no text, no border or letterbox. Make the widest landscape possible, maximum detail.

### 온천과 라운지의 Tripo 소품

설치한 Tripo 3D 플러그인의 공식 CLI로 2026년 12월 12일에 새 모델 네 가지를 만들었습니다. 각 요청은 `tripo-v3.1` 모델(`v3.1-20260211`)로 실행한 `text_to_model` 한 건입니다. 표의 소품 이름을 누르면 생성 당시의 미리보기가 열립니다. 실제 게임에서는 소파 등받이 높이와 재질, 등불 색을 조정했습니다.

| 소품 | 배포 파일 | 바이트 | Tripo 작업 ID 또는 출처 | 사용 크레딧 |
|---|---|---:|---|---:|
| [아이보리 3인 소파](https://cdn.sorow.co.kr/cloudspa/previews/cloud-sofa-v1.png) | [cloud-sofa-mobile-v1.glb](https://cdn.sorow.co.kr/cloudspa/models/cloud-sofa-mobile-v1.glb) | 346,672 | 7db2096e-f883-427e-95af-4999d0f41ff9 | 20 |
| [한지등](https://cdn.sorow.co.kr/cloudspa/previews/cedar-light-v1.png) | [cedar-light-mobile-v1.glb](https://cdn.sorow.co.kr/cloudspa/models/cedar-light-mobile-v1.glb) | 93,916 | 96b3f248-a9b7-4624-b8f2-cb4cfc712269 | 20 |
| [소나무 화분](https://cdn.sorow.co.kr/cloudspa/previews/pine-island-v1.png) | [pine-island-mobile-v1.glb](https://cdn.sorow.co.kr/cloudspa/models/pine-island-mobile-v1.glb) | 648,560 | e971b599-c7d6-4f7a-a026-20510df70753 | 20 |
| [다기 차반](https://cdn.sorow.co.kr/cloudspa/previews/tea-ritual-v1.png) | [tea-ritual-mobile-v1.glb](https://cdn.sorow.co.kr/cloudspa/models/tea-ritual-mobile-v1.glb) | 281,908 | 584c6cde-6329-41b8-afd7-e8b273ccdb52 | 20 |
| 처마와 라운지 등롱 | [tassel-pendant-mobile-v1.glb](https://cdn.sorow.co.kr/cloudspa/models/tassel-pendant-mobile-v1.glb) | 72,932 | 기존 Tripo 축제게시판 모델에서 분리 | 0 |

새 모델 4종에 총 80크레딧을 사용했고 작업 후 잔액은 920크레딧입니다. 게임용 모델 5종의 합계는 1,443,988바이트입니다. 텍스처를 포함한 GLB를 Meshopt로 압축했습니다.

탕과 입구에는 달문, 꽃수레, 돌탕, 돌무더기를 배치하지 않습니다. 한지등은 탕을 잇는 계단의 양쪽과 실내 협탁에 놓고, 등롱은 처마와 차탁 위에 걸었습니다. 소파 2개는 라운지 6석을 지원합니다. 모델을 받기 전이나 로드에 실패했을 때도 소파와 조명을 쓸 수 있습니다.

### 생성 입력

- 아이보리 3인 소파 (9500면 이내)
  One wide low three-seat sofa, three equal ivory boucle seat cushions, rounded upholstered back, slim curved walnut arms, pale sage and sand linen pillows at ends, inset walnut plinth. Luxury Japanese spa lounge. Front facing, symmetrical, no floor, no people.
- 한지등 (2400면 이내)
  One small Japanese andon lantern, cylindrical warm ivory washi shade with fine horizontal ribs, elegant dark walnut circular base and cap, thin brass handle, vertical walnut rails. Handcrafted spa light, no background, no ground.
- 소나무 화분 (7600면 이내)
  A low wide oval travertine planter, miniature windswept Japanese black pine with layered dark green needle pads and a sculptural trunk over moss and pale river stones. Luxury onsen garden, one cohesive planter, no floor or background.
- 다기 차반 (5600면 이내)
  One wide low oval walnut serving tray with a celadon ceramic teapot, two matching teacups, folded ivory hand towels and one small white blossom. Minimal elegant onsen lounge, realistic handmade materials, isolated, no floor, no table.

## 네 구역으로 나눈 선명한 도시 야경 v2

내장 image_gen으로 서로 다른 네 장을 새로 생성했습니다. 각 1254×1254 원본을 크기 변경 없이 WebP quality 94로 저장했습니다. 순서는 NW/NE/SW/SE이고, 합계 4,105,820 bytes입니다. 기존 한 장 대신 네 장을 좁게 이어서 사용하며, 반짝임과 주변 산은 실시간 장면에서 별도로 표현합니다. 목록 카드에는 같은 NW 이미지의 [768px 경량본](C:/Users/pc/Desktop/project/SHUIM/frontend/public/cloudspa/art/city-nw-card-v2.webp)을 사용합니다(229,390 bytes).

### NW

[city-nw-v2.webp](C:/Users/pc/Desktop/project/SHUIM/frontend/public/cloudspa/art/city-nw-v2.webp)

Use case: photorealistic-natural. Asset type: an exceptionally detailed aerial NIGHT CITY ground texture tile for a cloud hot spring game. A believable dense modern East Asian metropolis photographed from several kilometers high, camera looking exactly straight DOWN, nadir, no horizon, no sky, no clouds, no foreground or mountain in the tile. Square frame, completely filled from edge to edge with urban neighborhoods. Extremely sharp building rooftops, thousands of tiny distinct warm champagne window lights, crisp ivory and amber roads, darker navy rooftops, believable parks and varied heights. Cinematic realistic photographic aerial texture, luminous but not overexposed, no bloom blur or depth of field, no mist or motion blur. Consistent neutral midnight lighting across frame. Keep all four corners filled with small urban neighborhoods rather than dramatic large landmarks. The edges should have a mixture of low-rise blocks and a few diagonal amber streets so this can blend with neighboring city tiles. No text, logos, labels, map icons, frames or watermark. The whole square should show an equal photographic scale. Render highest available square resolution and microscopic clear architectural details. Northwest district: an intricate old-city street fabric mixed with medium office buildings, several long amber boulevards curving gently from left to lower-right, a small dark park near the middle, and many tiny white lights; no huge isolated tower or water body.

### NE

[city-ne-v2.webp](C:/Users/pc/Desktop/project/SHUIM/frontend/public/cloudspa/art/city-ne-v2.webp)

Use case: photorealistic-natural. Asset type: an exceptionally detailed aerial NIGHT CITY ground texture tile for a cloud hot spring game. A believable dense modern East Asian metropolis photographed from several kilometers high, camera looking exactly straight DOWN, nadir, no horizon, no sky, no clouds, no foreground or mountain in the tile. Square frame, completely filled from edge to edge with urban neighborhoods. Extremely sharp building rooftops, thousands of tiny distinct warm champagne window lights, crisp ivory and amber roads, darker navy rooftops, believable parks and varied heights. Cinematic realistic photographic aerial texture, luminous but not overexposed, no bloom blur or depth of field, no mist or motion blur. Consistent neutral midnight lighting across frame. Keep all four corners filled with small urban neighborhoods rather than dramatic large landmarks. The edges should have a mixture of low-rise blocks and a few diagonal amber streets so this can blend with neighboring city tiles. No text, logos, labels, map icons, frames or watermark. The whole square should show an equal photographic scale. Render highest available square resolution and microscopic clear architectural details. Northeast district: modern business neighborhoods with a cluster of elegant moderately tall towers in the middle-right, warm illuminated avenue grids and a fine web of narrower local roads, several small tree-lined dark parks. The density continues to all edges, no giant skyscraper closeup or water body.

### SW

[city-sw-v2.webp](C:/Users/pc/Desktop/project/SHUIM/frontend/public/cloudspa/art/city-sw-v2.webp)

Use case: photorealistic-natural. Asset type: an exceptionally detailed aerial NIGHT CITY ground texture tile for a cloud hot spring game. A believable dense modern East Asian metropolis photographed from several kilometers high, camera looking exactly straight DOWN, nadir, no horizon, no sky, no clouds, no foreground or mountain in the tile. Square frame, completely filled from edge to edge with urban neighborhoods. Extremely sharp building rooftops, thousands of tiny distinct warm champagne window lights, crisp ivory and amber roads, darker navy rooftops, believable parks and varied heights. Cinematic realistic photographic aerial texture, luminous but not overexposed, no bloom blur or depth of field, no mist or motion blur. Consistent neutral midnight lighting across frame. Keep all four corners filled with small urban neighborhoods rather than dramatic large landmarks. The edges should have a mixture of low-rise blocks and a few diagonal amber streets so this can blend with neighboring city tiles. No text, logos, labels, map icons, frames or watermark. The whole square should show an equal photographic scale. Render highest available square resolution and microscopic clear architectural details. Southwest district: residential and commercial neighborhoods with gracefully curved illuminated avenues, a restrained narrow dark canal near the center-left and two tiny bridges, mixed low and midrise city blocks reaching all four edges; the canal occupies less than ten percent and does not touch the outer edges.

### SE

[city-se-v2.webp](C:/Users/pc/Desktop/project/SHUIM/frontend/public/cloudspa/art/city-se-v2.webp)

Use case: photorealistic-natural. Asset type: an exceptionally detailed aerial NIGHT CITY ground texture tile for a cloud hot spring game. A believable dense modern East Asian metropolis photographed from several kilometers high, camera looking exactly straight DOWN, nadir, no horizon, no sky, no clouds, no foreground or mountain in the tile. Square frame, completely filled from edge to edge with urban neighborhoods. Extremely sharp building rooftops, thousands of tiny distinct warm champagne window lights, crisp ivory and amber roads, darker navy rooftops, believable parks and varied heights. Cinematic realistic photographic aerial texture, luminous but not overexposed, no bloom blur or depth of field, no mist or motion blur. Consistent neutral midnight lighting across frame. Keep all four corners filled with small urban neighborhoods rather than dramatic large landmarks. The edges should have a mixture of low-rise blocks and a few diagonal amber streets so this can blend with neighboring city tiles. No text, logos, labels, map icons, frames or watermark. The whole square should show an equal photographic scale. Render highest available square resolution and microscopic clear architectural details. Southeast district: a vibrant tightly packed urban area with intimate golden streets and a broad boulevard curving through the center-right, a modest downtown cluster near the lower center, tiny warm apartment windows interspersed with cool white lights and dark landscaped patches; no large water body.

추가로 모든 바닥·층별 벽면·먹구름 외피에 사용하는 구름 표면 텍스처를 내장 image_gen으로 생성했습니다. [기본 표면](C:/Users/pc/Desktop/project/SHUIM/frontend/public/cloudspa/art/cloud-surface-v1.webp), [모바일 표면](C:/Users/pc/Desktop/project/SHUIM/frontend/public/cloudspa/art/cloud-surface-mobile-v1.webp). 같은 한 장을 면 방향에 맞게 재사용하며 밝기 변화를 미세한 표면 굴곡에도 반영합니다.

## 구름 표면 최종 프롬프트

Use case: photorealistic-natural. Asset type: a square seamless tiling albedo/detail texture for a beautiful walkable cloud mountain and five connected cloud hot-spring terraces in a realtime 3D game. Primary request: photographic close-up of dense ivory-white cumulus vapor, looking straight down into a full-frame continuous blanket of intricately billowing soft cloud. Fine airy wisps with rich organic soft rounded cauliflower relief in several scales; connected billows everywhere, tiny delicate translucent mist curls filling gaps, very subtle silver-blue and lavender occlusion in deeper creases. The physical surface is unmistakably fluffy CLOUD, not marble, stone, cotton fibers, fur, snow, foam bubbles, or plastic spheres. All edges must tile seamlessly. Even diffuse neutral illumination, no dramatic directional shadows or highlights, no blue sky gaps, no horizon, no objects, no transparent background; continuous white cloud across every pixel and all edges. Strong enough soft photographic internal detail to remain visible when mapped across large floor and cliff geometry, but overall light neutral ivory with soft cool gray shadow pockets. Non-directional uniform texture scale and exposure, no main focal object. This is a PBR-ready seamless texture only, no rendered scene, no pool, no buildings, no framing, no text, no watermark. Highest available square detail.

내장 image_gen 도구로 제작했습니다. 첨부된 구름 온천과 도시 야경의 분위기를 참고한 새 이미지이며, Sharp로 크기와 WebP 형식만 최적화했습니다. 구름은 원본의 실제 알파 채널을 보존했습니다.

| 파일 | 크기 | 용량 |
|---|---|---|
| [도시](C:/Users/pc/Desktop/project/SHUIM/frontend/public/cloudspa/art/city-night-v1.webp) | 1254×1254 | 780,588 bytes |
| [모바일 도시](C:/Users/pc/Desktop/project/SHUIM/frontend/public/cloudspa/art/city-night-mobile-v1.webp) | 1024×1024 | 481,070 bytes |
| [구름](C:/Users/pc/Desktop/project/SHUIM/frontend/public/cloudspa/art/cloud-bank-v1.webp) | 1536×1024 | 185,168 bytes |
| [모바일 구름](C:/Users/pc/Desktop/project/SHUIM/frontend/public/cloudspa/art/cloud-bank-mobile-v1.webp) | 768×512 | 55,390 bytes |

## 도시 최종 프롬프트

Use case: photorealistic-natural. Asset type: high resolution aerial city night ground texture for a beautiful cloud-top hot-spring game; the texture will be on a huge horizontal plane far below the player, viewed through gaps in clouds. Primary request: a breathtaking realistic nighttime aerial photograph of a very large dense modern East Asian coastal metropolis from several kilometers above, looking straight DOWN (nadir, orthographic-like, absolutely no horizon, sky, foreground, aircraft window or clouds). Reference mood: tiny sparkling gold and warm white city lights, long elegant amber-lit avenues, a wide dark blue river curving diagonally, refined bridges with chains of lights, neighborhoods with realistically irregular street grids and thousands of small individual rooftops. The city fills the entire image all the way to every edge. Rich small details but composed, believable scale across the frame; a very wide area, not close to any single skyscraper. Colors: deep midnight navy between buildings, golden champagne roads, small cool white and occasional turquoise lights, luminous but never overexposed. Soft natural atmospheric depth, premium cinematic photographic realism. Square composition, highest available detailed resolution. No text, map labels, logos, watermark, frames, borders, vignettes, mountains, astronomical objects, repeated mirrored features, cartoon geometry. This is only the distant city terrain image, not a picture of the game or resort.

## 구름 최종 프롬프트

Use case: photorealistic-natural. Asset type: a single high-quality cloud billboard texture with a genuinely transparent alpha background for a Three.js cloud-top spa. Primary request: one isolated magnificent soft fluffy cumulus cloud, an organically connected sculptural cloud bank, moonlit ivory white with subtly cool periwinkle shadow pockets, warmly luminous rounded upper billows and beautifully fine realistic vapor details, deep volume but an airy soft feathered translucent vapor perimeter. Wide landscape composition roughly 3:2; the entire cloud comfortably fits with clear transparent margin on all four sides. Shape horizontally extended with asymmetrical rounded puffs, fuller middle, tapering wisps at either side, a softly irregular lower edge. Real atmospheric photographic quality, gentle diffuse overhead moonlight and natural shadows within the cloud. Keep the highlights neutral ivory, not yellow; shadows soft lavender, not black. No scene, no sky, no land, no sun or moon, no stars, no buildings, no people, no extra disconnected clouds, no grid or checkerboard, no text, no logo, no watermark. The background must be actually transparent, NOT painted black, white or checkerboard. This asset is reused at varying scales around a large walkable cloud island and cloud hot spring rims, so detailed beautiful billows and excellent clean alpha are paramount.

## 라운지 달빛 한지 벽화

내장 GPT 이미지 생성 도구로 제작한 [벽화](https://cdn.sorow.co.kr/cloudspa/art/moonlit-hanji-v1.webp)를 1024×1024 WebP로 저장했습니다. 실내의 원형 목재 틀에 맞춰 3D 장면에서 원판에 입힙니다.

Square 1:1 edge-to-edge image. A breathtaking luminous Korean landscape ink-and-mineral-pigment painting on translucent amber hanji, designed as a backlit mural for an elegant Korean hot spring teahouse in the clouds. Flat frontal reproduction of the art only, no room or border. Full bleed. The image will be cropped to a CIRCLE in the game: concentrate all the important shapes within the central 85 percent diameter, but paint all the way to the corners. Composition: one large creamy ivory full moon slightly above center in an apricot gold dusk sky, occupying 26% of the image width, small fine gold flecks and thin horizontal wisps of cloud crossing under it. Many layers of expressive Korean mountain ridges emerging from curling luminous golden mist and a silvery winding river, receding hazy peaks in warm ochre, foreground in contrasting rich deep peacock jade and warm dark smoky umber. A graceful windswept Korean pine bending in from the right, and one delicate dark branch of flowering white plum with sparse cream petals arching from upper left, framing the glowing sky without covering the moon. Tiny gilded accents on the contours of mountain ridges. Visually striking from a distance, exquisite very fine traditional brushwork and tactile fibers close up, serene, poetic and lush. No text, no calligraphy, no seals, no border or circle drawn, no frames, no watermark, no modern objects, no lamps, no people, no interior, no mockup.
