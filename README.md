<p align="right"><b>日本語</b> | <a href="README.en.md">English</a></p>

# 2D物理シミュレーション・ラボ

[![ビルの爆破解体](docs/images/hero.webp)](https://kumi0708.github.io/physics-simulation-benchmark-lab/)

剛体、破壊、水、煙、布の13シーンを、**2D表現だけ**で動かすブラウザー向けの物理デモです。物理エンジンもレンダラーも自作で、ライブラリ、画像素材、ビルド手順はありません。

### ▶ [ブラウザーで遊ぶ](https://kumi0708.github.io/physics-simulation-benchmark-lab/)

WebGL2が動くPCかスマートフォンで開いてください。インストールは不要です。

**目次**：[13のシーン](#13のシーン) ・ [全体の流れ](#全体の流れ) ・ [物理の仕組み](#物理の仕組み) ・ [絵作りの仕組み](#絵作りの仕組み) ・ [計測結果](#計測結果) ・ [操作](#操作) ・ [手元で動かす](#手元で動かす) ・ [限界](#限界) ・ [謝辞](#謝辞とライセンス)

---

## 13のシーン

画像を押すと、そのシーンが開きます。

<table>
<tr>
<td width="50%"><a href="https://kumi0708.github.io/physics-simulation-benchmark-lab/#implosion"><img src="docs/images/scene-implosion.webp" width="100%" alt="ビルの爆破解体"></a><br><b>ビルの爆破解体</b><br>柱と梁を約1,000か所の「壊れる結合」でつなぎ、下の階から発破します。崩れ方は決め打ちせず、荷重が強度を超えた結合から切れていきます。粉塵は格子流体です。</td>
<td width="50%"><a href="https://kumi0708.github.io/physics-simulation-benchmark-lab/#tower"><img src="docs/images/scene-tower.webp" width="100%" alt="ソルバー比較"></a><br><b>ソルバー比較：鉄球とビル</b><br>左右のビルは同じもので、解き方だけが違います。左は1フレームに1回解く素朴な方法、右は8回に刻むTGSです。左は鉄球が当たる前に自重で沈みます。</td>
</tr>
<tr>
<td><a href="https://kumi0708.github.io/physics-simulation-benchmark-lab/#water"><img src="docs/images/scene-water.webp" width="100%" alt="決壊と浮力"></a><br><b>決壊と浮力</b><br>約4,000粒子のPBF（位置ベース流体）です。浮力の式はなく、木箱やアヒルは粒子を押しのけた反作用で浮きます。</td>
<td><a href="https://kumi0708.github.io/physics-simulation-benchmark-lab/#campfire"><img src="docs/images/scene-campfire.webp" width="100%" alt="焚き火と煙"></a><br><b>焚き火と煙</b><br>GPUで流れ場を毎フレーム解きます。揺れる丸太は流れの障害物になり、炎は光源として周囲を照らします。</td>
</tr>
<tr>
<td><a href="https://kumi0708.github.io/physics-simulation-benchmark-lab/#dominoes"><img src="docs/images/scene-dominoes.webp" width="100%" alt="ドミノの波"></a><br><b>ドミノの波</b><br>450枚が6段の棚を折り返します。触れられるまでドミノは眠っていて計算を省くため、450枚でも1フレーム0.2ms前後です。</td>
<td><a href="https://kumi0708.github.io/physics-simulation-benchmark-lab/#avalanche"><img src="docs/images/scene-avalanche.webp" width="100%" alt="岩なだれ"></a><br><b>岩なだれ</b><br>約1,100個の凸多角形の岩が山小屋を壊します。接触は最大で約2,700組です。雪煙は岩の速度から発生します。</td>
</tr>
<tr>
<td><a href="https://kumi0708.github.io/physics-simulation-benchmark-lab/#rube"><img src="docs/images/scene-rube.webp" width="100%" alt="からくり装置"></a><br><b>からくり装置</b><br>球、ドミノ、水車、歯車、鎖のおもり、扉がつながります。ヒンジ、距離拘束、歯車拘束を組み合わせ、動力は重力だけです。</td>
<td><a href="https://kumi0708.github.io/physics-simulation-benchmark-lab/#market"><img src="docs/images/scene-market.webp" width="100%" alt="スーパーの棚崩し"></a><br><b>スーパーの棚崩し</b><br>箱、缶、ボトルは棚に載っているだけです。カートが当たると棚の結合が切れ、商品が摩擦と接触だけで崩れます。</td>
</tr>
<tr>
<td><a href="https://kumi0708.github.io/physics-simulation-benchmark-lab/#bowling"><img src="docs/images/scene-bowling.webp" width="100%" alt="ボウリング・ピラミッド"></a><br><b>ボウリング・ピラミッド</b><br>ピン91本を13段に積みます。1本のピンは凸多角形と円の複合形状で、重い球との質量差が大きい衝突を解きます。</td>
<td><a href="https://kumi0708.github.io/physics-simulation-benchmark-lab/#galton"><img src="docs/images/scene-galton.webp" width="100%" alt="ゴルトンボード"></a><br><b>ゴルトンボード</b><br>1,500個の球が釘で左右に分かれ、釣鐘型に積もります。白い曲線は、積もった球の平均と分散から毎回計算した正規分布です。</td>
</tr>
<tr>
<td><a href="https://kumi0708.github.io/physics-simulation-benchmark-lab/#cloth"><img src="docs/images/scene-cloth.webp" width="100%" alt="洗濯物と旗"></a><br><b>洗濯物と旗</b><br>約2,600の質点をXPBDで解きます。風は布の向きに応じて効き、「切る」ツールでなぞると裂けます。</td>
<td><a href="https://kumi0708.github.io/physics-simulation-benchmark-lab/#earthquake"><img src="docs/images/scene-earthquake.webp" width="100%" alt="地震"></a><br><b>地震：揺れる振動台</b><br>レンガ、石、木、コンクリートを同じ台で揺らします。違いは形、密度、結合の強度だけです。下の波形が台の動きです。</td>
</tr>
<tr>
<td><a href="https://kumi0708.github.io/physics-simulation-benchmark-lab/#jenga"><img src="docs/images/scene-jenga.webp" width="100%" alt="ジェンガ"></a><br><b>ジェンガ</b><br>つかみ具が1本ずつ抜きます。3本目までは釣り合い、4本目で重心が支えの外に出て倒れます。</td>
<td></td>
</tr>
</table>

---

## 全体の流れ

物理はCPU（JavaScript）、煙と描画はGPU（WebGL2）が受け持ちます。

```mermaid
flowchart LR
  subgraph CPU["CPU：1/60秒ごと"]
    A[一様グリッドで<br>候補ペアを探す] --> B[SATで<br>接触点を求める]
    B --> C[TGS Soft<br>サブステップで解く]
    C --> D[結合の破断<br>スリープ]
    D --> E[PBFの水<br>XPBDの布]
  end
  subgraph GPU["GPU：WebGL2"]
    F[Gバッファ] --> G[JFAで距離場]
    G --> H[影・遮蔽・点光源]
    S[煙の流体計算] --> I
    H --> I[水・煙・炎を重ねる]
    I --> J[ブルーム<br>トーンマップ]
  end
  E --> F
  E --> S
```

## 物理の仕組み

### 1. ぶつかりそうな組だけを探す：一様グリッド

![一様グリッド](docs/images/tech-grid.webp)

1,100個の岩を総当たりで調べると約60万組になります。空間をマス目に区切り、同じマスに入った物どうしだけを調べます。マスへの振り分けは計数ソートなので、毎フレーム作り直しても安く済みます。図の青いマスは物が入っているセル（濃いほど多い）、橙の線は実際に接触した組です。地形のような大きな形は別扱いにしています。

→ [`src/physics/world.js`](src/physics/world.js)

### 2. どこで、どの向きに触れているか：SATとクリッピング

![接触点と撃力](docs/images/tech-contacts.webp)

凸多角形は**分離軸定理（SAT）**で一番浅い重なりの向きを求め、相手の辺を切り取って最大2点の接触点を作ります。図の赤い点が接触点、橙の線がそこで働く力です。まだ離れていても次のフレームで届く距離なら先に接触を作り（投機的接触）、すり抜けを防ぎます。

→ [`src/physics/collide.js`](src/physics/collide.js)

### 3. 積んでも沈まない：TGS Soft

![ソルバー比較グラフ](docs/images/tech-solver.webp)

接触や結合は互いに影響し合うので、少しずつ直しながら答えに近づけます。同じ手間なら、1フレーム内で反復を増やすより**時間を細かく刻む**ほうがよく収束します。このエンジンは次の4つを組み合わせます。

| 手法 | 役割 |
|---|---|
| サブステップ | 1/60秒をシーンに応じて4〜10回に刻み、各回で1度ずつ解く |
| ソフト拘束 | めり込みを「ばねとダンパー」として戻し、跳ね返りを抑える |
| relax | 位置を直すために加えた余分な速度を、最後に取り除く |
| ウォームスタート | 前フレームの力を初期値に使う。接触の対応づけはハッシュ表で行う |

グラフは「ソルバー比較」シーンの屋上の沈みです。3秒後、素朴な方法は**242cm**、8サブステップは**2.2cm**でした。左側はウォームスタートとrelaxも切った、説明用の素朴な設定です。特定の既存エンジンの性能を示すものではありません。

### 4. 荷重で壊れる：壊れる結合

![結合にかかる荷重](docs/images/tech-bonds.webp)

建物は、部材どうしを**結合**で溶接したものです。接している辺の長さに比例した強度を自動で割り当て、かかった力かモーメントが強度を超えると切れます。図の青は余裕あり、橙は中程度、赤は破断寸前です。柱を失った階の荷重が隣へ移り、連鎖して崩れる様子が見えます。

### 5. 石らしい破片：ボロノイ分割

![ボロノイ分割](docs/images/tech-voronoi.webp)

母点（赤）をまき、各点に一番近い領域へ板を切り分けます。破片はすべて凸多角形になるので、そのままSATに渡せます。「地震」のコンクリートの門に使っています。あらかじめ分割した破片を結合でつないでおき、揺れで結合が切れると石らしい形に割れます。

→ [`src/physics/geometry.js`](src/physics/geometry.js)

### 6. 水：PBFと剛体の双方向連成

![水の粒子と速度](docs/images/tech-fluid.webp)

各粒子の周りの密度が基準を超えたら、超えない位置まで粒子を押し広げます。これを1フレームに3サブステップ×3反復行います。図は速さで色分けしたもので、青が遅く、橙が速い粒子です。

剛体に入り込んだ粒子は外へ押し出し、**同じ大きさの力を剛体へ返します**。深いところほど強く押されるので、浮力の式を書かなくても軽い物は浮き、重い物は沈みます。

→ [`src/physics/fluid.js`](src/physics/fluid.js)

### 7. 煙と炎：GPU上の格子流体

| 完成画 | 濃度（緑）と温度（赤） | 速度（色が向き） |
|---|---|---|
| ![焚き火の完成画](docs/images/pass-smoke-final.webp) | ![煙の濃度と温度](docs/images/pass-smoke-density.webp) | ![煙の速度場](docs/images/pass-smoke-velocity.webp) |

Stable Fluidsの手順をフラグメントシェーダーで実行します。

1. **移流**：流れに乗せて速度、濃度、温度を運ぶ
2. **外力**：熱い所を持ち上げ、渦を強める（vorticity confinement）
3. **圧力**：湧き出しがなくなる圧力をヤコビ法28回で求める
4. **射影**：圧力の勾配を引き、渦の残る流れにする

剛体の形と速度も格子へ書き込むため、丸太や瓦礫が煙をかき分けます。煙から剛体への力は返していません。

### 8. 布：XPBD

![布の質点と拘束](docs/images/tech-cloth.webp)

質点を縦横、斜め、1つ飛ばしの拘束でつなぎ、10サブステップで解きます。完全な平面内の計算ではしわができないので、質点だけは**奥行きzを持つ2.5D**です。図の色がzで、画面にはzを捨ててそのまま投影します。陰影だけがzから求めた法線を使います。

→ [`src/physics/cloth.js`](src/physics/cloth.js)

---

## 絵作りの仕組み

3Dモデル、3Dカメラ、透視投影は使っていません。すべて平らな図形ですが、各ピクセルに**法線と高さ**を持たせて光を計算します。アプリの「描画パス」から、下の途中経過を動かしながら見られます。

| 1. アルベド（素の色） | 2. 法線 | 3. 距離場 |
|---|---|---|
| ![アルベド](docs/images/pass-albedo.webp) | ![法線](docs/images/pass-normal.webp) | ![距離場](docs/images/pass-sdf.webp) |
| 木目、コンクリート、金属などを式で描く | 角の面取りや球の丸みを向きとして記録 | 各点から最も近い物体までの距離 |

| 4. 影と遮蔽 | 5. 光だけ | 6. 完成画 |
|---|---|---|
| ![影](docs/images/pass-shadow.webp) | ![光](docs/images/pass-light.webp) | ![完成画](docs/images/pass-final.webp) |
| 距離場をたどって影と隅の暗さを作る | 太陽、空、地面、点光源を合計 | 背景、光芒、ブルームを重ねる |

- **Gバッファ**：物体は四角形のインスタンス描画1回でまとめて描きます。輪郭はピクセルごとのSDFで切り抜くので、拡大しても滑らかです。
- **ジャンプフラッディング（JFA）**：画面全体の距離場を10回ほどのパスで作ります。回数は解像度の対数でしか増えません。
- **高さ付きの2D影**：光の方向へ距離場を進みながら光線の高さを上げます。背の低い物の影は短く、高い物の影は長く落ちます。
- **炎の照明**：炎は点光源でもあり、同じ距離場で遮られます。

| 炎が作る光と影 | 水の厚みと泡 | 水の完成画 |
|---|---|---|
| ![炎の光](docs/images/pass-smoke-light.webp) | ![水の厚み](docs/images/pass-water-field.webp) | ![水の完成画](docs/images/pass-water-final.webp) |

水は粒子をぼかして足し合わせ、しきい値で1枚の水面にします（メタボール）。その厚みの傾きで背景を屈折させ、深さによる色の吸収、水面の反射、集光模様、泡を加えます。

背景画はCanvas2Dで手続き的に描いています。最後にブルームとACES風のトーンマップをかけます。

→ [`src/render/shaders.js`](src/render/shaders.js)、[`src/render/renderer.js`](src/render/renderer.js)

---

## 計測結果

Apple M2、Node.js v24で、**描画なし**の物理計算だけを12秒ぶん（720フレーム）測った結果です。60fpsの予算は1フレーム16.7msです。

| シーン | 規模（最大） | 接触（最大） | 平均 ms | 95% ms | 最大 ms |
|---|---:|---:|---:|---:|---:|
| ビルの爆破解体 | 剛体 492 | 363 | 0.60 | 1.19 | 14.3 |
| ソルバー比較：鉄球とビル | 剛体 378 | 328 | 0.52 | 0.70 | 6.5 |
| 決壊と浮力 | 粒子 4,060 | 23 | 7.76 | 8.00 | 34.2 |
| 焚き火と煙 | 剛体 13 | 18 | 0.02 | 0.05 | 0.2 |
| ドミノの波 | 剛体 456 | 153 | 0.14 | 0.22 | 0.3 |
| 岩なだれ | 剛体 1,158 | 2,727 | 4.03 | 4.76 | 5.6 |
| からくり装置 | 剛体 183 | 332 | 0.17 | 0.43 | 0.8 |
| スーパーの棚崩し | 剛体 418 | 894 | 1.57 | 2.13 | 2.3 |
| ボウリング・ピラミッド | 剛体 109 | 267 | 0.34 | 0.42 | 0.6 |
| ゴルトンボード | 剛体 1,080 | 1,730 | 0.99 | 1.74 | 2.0 |
| 洗濯物と旗 | 質点 2,634 | 11 | 6.37 | 6.73 | 25.2 |
| 地震：揺れる振動台 | 剛体 231 | 310 | 0.55 | 0.67 | 0.8 |
| ジェンガ | 剛体 36 | 72 | 0.08 | 0.13 | 0.5 |

平均と95パーセンタイルは全シーンで予算内です。ただし水と布は最大値が16.7msを超え、一瞬引っかかることがあります。煙はGPUで計算するため、この表に含みません。ゴルトンボードは12秒時点の球数です。元データは [`docs/benchmark.json`](docs/benchmark.json) にあります。

---

## 操作

| 操作 | 内容 |
|---|---|
| つかむ（`1`） | 物や布をドラッグする |
| 球を落とす（`2`） | 押した場所に重い球を出す |
| 爆風（`3`） | 剛体、水、煙、布を吹き飛ばす |
| 切る（`4`） | なぞった布と結合を切る |
| `Space` / `R` | 一時停止 / やり直す |
| `←` `→` | 前後のシーンへ移る |

右上のパネルで、描画パス、再生速度、重力、画質を変えられます。表示が重いときは画質が自動で一段下がります。

## 手元で動かす

```bash
git clone https://github.com/kumi0708/physics-simulation-benchmark-lab.git
cd physics-simulation-benchmark-lab
npm start        # http://localhost:8123
npm test         # 物理の検証12件
npm run bench    # 上の表を測り直す
```

必要なのはNode.jsだけで、`npm install`は不要です。テストでは、自由落下と理論値の一致、20段の積み木、摩擦角、反発、振り子、ボロノイの面積、浮き沈み、布の切断、同じ条件で同じ結果になること（決定性）などを確かめます。

```text
src/physics/   剛体・水・布の計算（DOMに依存せず、Node.jsでも動く）
src/render/    WebGL2レンダラーとシェーダー（煙の計算もここ）
src/scenes/    13シーンの配置と背景画
src/sim.js     物理どうしの連携、粉塵や火花の発生
tools/         開発サーバー、計測、README画像の生成
```

## 限界

- 見た目と速度を優先したデモです。実際の建物や防災の評価には使えません。
- 棚崩しでは、激しく崩れる瞬間に商品どうしや床へのめり込みが目立つことがあります（計測した最大は約0.7m）。
- 水は完全には非圧縮ではなく、深い所で1割ほど縮みます。沈んだ物の下に粒子が数層残ることもあります。
- 布どうしは衝突しません。布が当たるのは丸い剛体だけです。
- WebGL2と`EXT_color_buffer_float`が必要です。対応していない環境では、その旨を表示します。

## 謝辞とライセンス

題材は、Blender/Python向けの物理エンジン [voyager-so/physika](https://github.com/voyager-so/physika) の作例から着想を得ました。こちらは2Dでゼロから書いた別の実装で、**Physikaのコード、モデル、画像は含みません**。公式のプロジェクトでもありません。

参考にした手法：

- Erin Catto, [Solver2D](https://box2d.org/posts/2024/02/solver2d/)（TGS Soft）
- Macklin and Müller, *Position Based Fluids* (2013)
- Macklin, Müller and Chentanez, *XPBD* (2016)
- Jos Stam, *Stable Fluids* (1999)
- Rong and Tan, *Jump Flooding in GPU* (2006)

[MIT License](LICENSE)
