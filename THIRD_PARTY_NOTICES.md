# 第三方许可证清单（Third-Party Notices）

麻雀（Maque）自身的界面设计、图标、文案与源代码为项目原创内容，不在此清单范围内。本项目不包含任何第三方产品的品牌素材、私有资源、截图或缓存提取文件。

以下清单记录随应用分发或参与构建的第三方软件组件、字体与开发工具。各组件版权归其各自作者所有，并按其各自许可证使用。版本以 `bun.lock`、`package.json`、`src-tauri/Cargo.lock` 与 `src-tauri/Cargo.toml` 为准，核对日期为 2027-01-02。

## 素材审计结果

- `public/maque.svg` 为本项目原创麻雀图标；`src-tauri/icons/` 下的桌面与移动端图标均由该 SVG 生成。
- 运行时图标统一由 `@ant-design/icons` 依赖包提供，少量无内置对应形状的图标使用 Ant Design `Icon` 组件包装项目自绘矢量。
- 字体由 `@fontsource-variable/noto-sans-sc` 与 `@fontsource-variable/outfit` 依赖包提供，遵循 SIL Open Font License 1.1；仓库内未复制系统字体或其他第三方字体文件。
- 仓库内没有第三方图片、音频、视频、PDF、Draw.io 模板或设计文件；已移除项目脚手架遗留的模板图标。
- `src-tauri/windows/nsis/installer.nsi` 与 `src-tauri/windows/msi/main.wxs` 基于 Tauri CLI 2.13.1 的安装器模板修改，遵循 Apache-2.0 OR MIT 许可证。
- 演示与导出内容中的示例文字、图表定义、画板内容均为本项目编写或由用户本地生成。

## 前端运行时依赖

| 组件 | 版本 | 许可证 | 上游地址 |
| --- | --- | --- | --- |
| `@fontsource-variable/noto-sans-sc` | 6.0.1 | OFL-1.1 | https://github.com/fontsource/font-files |
| `@fontsource-variable/outfit` | 6.0.0 | OFL-1.1 | https://github.com/fontsource/font-files |
| `@ant-design/icons` | 6.3.4 | MIT | https://github.com/ant-design/ant-design-icons |
| `@earendil-works/pi-agent-core` | 1.12.0 | MIT | https://github.com/earendil-works/pi-mono |
| `@earendil-works/pi-ai` | 1.12.0 | MIT | https://github.com/earendil-works/pi-mono |
| `@excalidraw/excalidraw` | 0.18.1 | MIT | https://github.com/excalidraw/excalidraw |
| `@tauri-apps/api` | 2.13.0 | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri |
| `@tauri-apps/plugin-dialog` | 2.9.0 | MIT OR Apache-2.0 | https://github.com/tauri-apps/plugins-workspace |
| `@tauri-apps/plugin-opener` | 2.7.3 | MIT OR Apache-2.0 | https://github.com/tauri-apps/plugins-workspace |
| `@tiptap/core`、`@tiptap/pm`、`@tiptap/react`、`@tiptap/starter-kit` 及所选 `@tiptap/extension-*` 扩展共 17 个直接声明的包 | 3.35.3 | MIT | https://github.com/ueberdosis/tiptap |
| `antd` | 6.7.5 | MIT | https://github.com/ant-design/ant-design |
| `clsx` | 2.1.1 | MIT | https://github.com/lukeed/clsx |
| `dayjs` | 1.11.23 | MIT | https://github.com/iamkun/dayjs |
| `dompurify` | 3.5.2 | MPL-2.0 OR Apache-2.0（本项目按 Apache-2.0 使用） | https://github.com/cure53/DOMPurify |
| `emoji-picker-react` | 5.8.1 | MIT | https://github.com/ealush/emoji-picker-react |
| `katex` | 0.19.4 | MIT | https://github.com/KaTeX/KaTeX |
| `lowlight` | 3.3.0 | MIT | https://github.com/wooorm/lowlight |
| `mammoth` | 1.13.1 | BSD-2-Clause | https://github.com/mwilliamson/mammoth.js |
| `marked` | 18.4.5 | MIT | https://github.com/markedjs/marked |
| `mermaid` | 13.0.0 | MIT | https://github.com/mermaid-js/mermaid |
| `motion` | 15.0.3 | MIT | https://github.com/motiondivision/motion |
| `perfect-freehand` | 1.2.3 | MIT | https://github.com/steveruizok/perfect-freehand |
| `react` | 18.3.1 | MIT | https://github.com/facebook/react |
| `react-dom` | 18.3.1 | MIT | https://github.com/facebook/react |
| `turndown` | 7.2.5 | MIT | https://github.com/mixmark-io/turndown |
| `turndown-plugin-gfm` | 1.0.2 | MIT | https://github.com/domchristie/turndown-plugin-gfm |
| `zustand` | 5.1.1 | MIT | https://github.com/pmndrs/zustand |

说明：

- 前端安装树中的包均为 MIT、ISC、Apache-2.0、BSD-2-Clause、BSD-3-Clause、MPL-2.0 或 OFL-1.1 等开源许可证；完整版本与依赖关系见 `bun.lock`，各包自带的 `LICENSE` 文件保留在 `node_modules/<package>/` 中。
- 重点传递依赖包括：`highlight.js` 11.11.2（BSD-3-Clause，经 `lowlight` 引入）、`dompurify` 的依赖 `@mixmark-io/domino` 2.3.0（BSD-2-Clause AND MIT）、`emoji-picker-react` 的依赖 `shipstyles` 1.1.0（MIT）、Excalidraw 的绘制与几何依赖（如 `roughjs` BSD-3-Clause、`perfect-freehand` MIT 等）、Mammoth 的文档解析依赖（BSD-2-Clause/MIT）、Mermaid 的词法/布局与图表依赖（MIT/ISC）、Ant Design 的 `rc-*` 与 `@ant-design/cssinjs` 系列（MIT）。
- 应用运行时不包含 `devDependencies` 中的构建工具；这些工具仅在开发与打包阶段使用。

## 前端构建与开发依赖

| 组件 | 版本 | 许可证 | 上游地址 |
| --- | --- | --- | --- |
| `@tauri-apps/cli` | 2.13.1 | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri |
| `@types/react` | 18.3.33 | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped |
| `@types/react-dom` | 18.3.7 | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped |
| `@types/turndown` | 5.0.6 | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped |
| `@vitejs/plugin-react` | 6.4.0 | MIT | https://github.com/vitejs/vite-plugin-react |
| `typescript` | 6.0.3 | Apache-2.0 | https://github.com/microsoft/TypeScript |
| `vite` | 8.4.6 | MIT | https://github.com/vitejs/vite |

说明：Vite 的传递依赖 `lightningcss` 1.33.0 采用 MPL-2.0，仅用于构建阶段，不随应用二进制分发。

## Rust / Tauri 依赖

### 直接依赖

| 组件 | 版本 | 许可证 | 上游地址 |
| --- | --- | --- | --- |
| `tauri` | 2.13.1 | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri |
| `tauri-build` | 2.8.1 | Apache-2.0 OR MIT | https://github.com/tauri-apps/tauri |
| `tauri-plugin-dialog` | 2.9.0 | Apache-2.0 OR MIT | https://github.com/tauri-apps/plugins-workspace |
| `tauri-plugin-opener` | 2.7.3 | Apache-2.0 OR MIT | https://github.com/tauri-apps/plugins-workspace |
| `serde` | 1.0.230 | MIT OR Apache-2.0 | https://github.com/serde-rs/serde |
| `serde_json` | 1.0.157 | MIT OR Apache-2.0 | https://github.com/serde-rs/json |
| `rusqlite` | 0.44.0 | MIT | https://github.com/rusqlite/rusqlite |
| `libsqlite3-sys` | 0.41.0 | MIT | https://github.com/rusqlite/rusqlite |
| `chrono` | 0.4.46 | MIT OR Apache-2.0 | https://github.com/chronotope/chrono |
| `uuid` | 1.30.0 | Apache-2.0 OR MIT | https://github.com/uuid-rs/uuid |
| `reqwest` | 0.12.28 | MIT OR Apache-2.0 | https://github.com/seanmonstar/reqwest |
| `futures-util` | 0.3.34 | MIT OR Apache-2.0 | https://github.com/rust-lang/futures-rs |
| `sha2` | 0.10.9 | MIT OR Apache-2.0 | https://github.com/RustCrypto/hashes |
| `semver` | 1.0.28 | MIT OR Apache-2.0 | https://github.com/dtolnay/semver |
| `tokio` | 1.55.1 | MIT | https://github.com/tokio-rs/tokio |

说明：`rusqlite` 的 `bundled` 特性会编译并静态链接 SQLite 3；SQLite 本身为公共领域软件（Public Domain）。

### 主要传递依赖

| 组件 | 版本 | 许可证 | 上游地址 |
| --- | --- | --- | --- |
| `tao` | 0.38.0 | Apache-2.0 | https://github.com/tauri-apps/tao |
| `wry` | 0.58.2 | Apache-2.0 OR MIT | https://github.com/tauri-apps/wry |
| `webview2-com` | 0.39.1 | MIT | https://github.com/wravery/webview2-rs |
| `hyper` | 1.13.1 | MIT | https://github.com/hyperium/hyper |
| `native-tls` | 0.2.18 | MIT OR Apache-2.0 | https://github.com/sfackler/rust-native-tls |
| `h2` | 0.4.21 | MIT | https://github.com/hyperium/h2 |
| `rustls` | 0.23.49 | Apache-2.0 OR ISC OR MIT | https://github.com/rustls/rustls |

说明：

- 当前 Windows 构建依赖树解析出 302 个第三方 crate（含本项目自身共 303 个包），以 MIT、Apache-2.0、MIT OR Apache-2.0 为主，并包含 Unicode-3.0、BSD-3-Clause、Zlib、Unlicense、0BSD、CC0-1.0、ISC 等宽松许可证。完整版本与依赖关系见 `src-tauri/Cargo.lock`，各 crate 的 `LICENSE` / `COPYRIGHT` 文件保留在 Cargo registry 中。
- 下列 Rust crate 采用 MPL-2.0：`cssparser` 0.38.0、`cssparser-macros` 0.7.1、`dtoa-short` 0.3.5、`option-ext` 0.2.0、`selectors` 0.41.0。其 Source Code Form 受 MPL-2.0 约束，对应源码可通过 `https://crates.io/crates/<crate>/<version>` 获取，许可证全文见 https://www.mozilla.org/media/MPL/2.0/index.txt 。
- WebView2 Runtime 是 Microsoft Edge WebView2 提供的系统级运行环境，受 Microsoft 软件许可条款约束，不属于本项目分发的第三方代码。

## 字体许可

1. **Noto Sans SC Variable**（`@fontsource-variable/noto-sans-sc` 6.0.1）
   - 版权：Copyright 2014-2021 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source'
   - 许可证：SIL Open Font License 1.1（OFL-1.1）
2. **Outfit Variable**（`@fontsource-variable/outfit` 6.0.0）
   - 版权：Copyright 2021 The Outfit Project Authors (https://github.com/Outfitio/Outfit-Fonts)
   - 许可证：SIL Open Font License 1.1（OFL-1.1）

字体文件按原样随依赖包分发，未单独出售；OFL-1.1 允许自由使用、研究与再分发，但不得单独出售字体本身，修改后亦不得使用原保留字体名称。

## 许可证全文

### MIT License

Copyright (c) the respective copyright holders.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

### ISC License

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

### BSD 3-Clause License

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.
3. Neither the name of the copyright holder nor the names of its contributors
   may be used to endorse or promote products derived from this software
   without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

### Apache License 2.0

                                 Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner that is granting the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS

   APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "[]"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

   Copyright [yyyy] [name of copyright owner]

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.

### SIL Open Font License 1.1

Copyright (c) the respective font copyright holders.

This Font Software is licensed under the SIL Open Font License, Version 1.1.
This license is copied below, and is also available with a FAQ at:
https://scripts.sil.org/OFL

-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded,
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
