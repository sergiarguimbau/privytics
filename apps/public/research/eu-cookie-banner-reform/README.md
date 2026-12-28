# EU cookie banner reform: where each clause is

Sources for https://privytics.com/blog/eu-cookie-banner-reform, read on 28 December 2026.

| Document | Copy we read | SHA-256 of the PDF |
| --- | --- | --- |
| Commission proposal COM(2025) 837 final, 19 November 2025 | Council register, [ST 15698/25](https://data.consilium.europa.eu/doc/document/ST-15698-2025-INIT/en/pdf), 154 PDF pages | `72530019cd364ffbd2d1b5f7dfe367d523fd7a6bc8e4ffed42ae8ab51050e351` |
| Council mandate, agreed 21 October 2026 | [ST 14756/26](https://data.consilium.europa.eu/doc/document/ST-14756-2026-INIT/en/pdf), 179 PDF pages | `52cb0236eecb796b0a06005d0137aba5525b86b942480b0c23aa95a24da56a7d` |
| Parliament procedure file | [2025/0360(COD)](https://oeil.europarl.europa.eu/oeil/en/procedure-file?reference=2025/0360(COD)) | web page |

We read the parts on data stored on a visitor's device in full, not the whole documents:
recitals 43a to 48, Article 3(15), Article 4(8), Article 5 and Article 11 of the amending regulation.

Not read: the Parliament's committee draft report (PE786.818, 22 June 2026), the amendments tabled on 27 July 2026 and the two committee opinions of November 2026, all listed in the procedure file.

The two EUR-Lex pages linked in the article refuse plain downloads. We opened them in a browser: the Commission proposal has the same Articles 88a and 88b as the copy above, and the ePrivacy Directive's latest consolidated version is still that of 19 December 2009.

| Subject | Commission (PDF page) | Council (PDF page) |
| --- | --- | --- |
| Audience measurement without consent | GDPR Article 88a(3)(c) (84) | ePrivacy Article 5(3)(c) (157), recital 44d (46) |
| A supplier may do the work | Recital 44 (40) | ePrivacy Article 5(3)(c) (157) |
| Refuse in one click | GDPR Article 88a(4)(a) (85) | ePrivacy Article 5(3), last subparagraph (158) |
| No new request after a refusal | GDPR Article 88a(4)(c), six months (85) | ePrivacy Article 5(3), last subparagraph, four months (158); exceptions in recital 45 (50) |
| Browser signals | GDPR Article 88b (85) | Struck out (144, 145; Article 88a on 143, 144), with recital 46 (50) |
| Date it would apply | GDPR Article 88a(5) and 88b(5), (7) (85) | ePrivacy Article 17(3) (158) |

The Council document marks deletions with strikethrough. Text extraction loses that mark, so
Articles 88a and 88b look alive in a plain text copy. Look at the pages themselves.

`check.sh` downloads both PDFs and checks that the clauses in `clauses.txt` are on these pages.
`results.txt` is its output on 28 December 2026.
