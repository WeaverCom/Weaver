# Third-party notices

Weaver includes material made by others. This file lists that material, its license and the notices those
licenses require. Weaver's own code is under the [GNU AGPL-3.0-or-later](LICENSE).

## System Reference Documents 5.1 and 5.2

Used in: the core packs `packs/srd-5-1` and `packs/srd-5-2`.

This work includes material taken from the System Reference Document 5.1 ("SRD 5.1") by Wizards of the Coast
LLC and available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is licensed
under the Creative Commons Attribution 4.0 International License available at
https://creativecommons.org/licenses/by/4.0/legalcode.

This work includes material from the System Reference Document 5.2 ("SRD 5.2") by Wizards of the Coast LLC,
available at https://www.dndbeyond.com/srd. The SRD 5.2 is licensed under the Creative Commons Attribution
4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.

Weaver converted this material into structured data and changed it: some names, formatting and tables were
adapted, and Weaver's own playstyle notes were added. Those changes are not part of the SRDs and are not
endorsed by Wizards of the Coast.

## 5e-database

Used in: the SRD 5.2 core pack (`packs/srd-5-2`): classes, subclasses, species and backgrounds were adapted
from this dataset.

Source: https://github.com/5e-bits/5e-database

```
MIT License

Copyright (c) [2018-2020] [Adrian Padua, Christopher Ward]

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
```

## Software libraries

Weaver is built with open-source libraries. Every build of the app includes `licenses.md` next to
`index.html`, with the name, version and full license text of each library bundled into it; for the website
it is at [weavercom.github.io/licenses.md](https://weavercom.github.io/licenses.md), and the portable
version, a single HTML file, carries the same list in a comment at the end of the file. The desktop shell's
libraries are listed in [`src-tauri/Cargo.toml`](src-tauri/Cargo.toml) and `src-tauri/Cargo.lock`, and
each library's license text ships with its source.
