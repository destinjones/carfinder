# United States (us): car taxes and fees for 2027

Encoded in `bdUS`, `data/states_us.json`, `data/us_local.json` and `data/us_tax.json`. Checked 23 December 2026.

- **California local rates**, table of 1 January 2027: Bell 10.25% to 11.25%, Lomita 11% to 11.25%.
  https://cdtfa.ca.gov/formspubs/l1048.pdf and https://cdtfa.ca.gov/taxes-and-fees/explanationoftaxratechanges.htm
- **Local tax in 12 more states** (checked 25 December 2026; tables and sources in `data/us_local.json`):
  Florida (county surtax on the first $5,000), Illinois (auto rate at the dealer, plus 1.25% for Chicago residents in
  six counties), Ohio, Washington (rate at delivery plus 0.5%), Arizona (rate at the dealer), Tennessee (local tax on
  the first $1,600 and the 2.75% single-article band), Missouri, Wisconsin, Pennsylvania, Nevada, Kansas (special
  improvement districts left out) and Arkansas (local tax on the first $2,500).
  Rule sources: https://www.ksrevenue.gov/pub1526.html , https://www.revenue.wi.gov/Pages/FAQS/pcs-county.aspx ,
  https://www.dfa.arkansas.gov/office/taxes/excise-tax-administration/sales-use-tax/sales-and-use-tax-faqs/ ,
  https://tax.illinois.gov/forms/sales/vehicleusetax/st-556-sales-tax-transaction-return-instructions.html ,
  https://azdor.gov/business/transaction-privilege-tax/motor-vehicle-sales
- **Estimates**: the local rate assumed before a place is picked (Florida 1%, Arkansas 3%, Tennessee 2.5%), and the
  Illinois state average, now 7.5% (was 8.8%, a general-merchandise figure that cars do not pay).
- **Nebraska, Utah and Wyoming** (tables effective 1 January 2027): Nebraska by registration address
  (https://revenue.nebraska.gov/sites/default/files/doc/legal/regs/1-020.pdf), Wyoming by the buyer's county, resort
  districts left out, and Utah by the dealer's location (https://tax.utah.gov/forms-pubs/pub-05/). Utah's resort,
  correctional-facility and capital-city taxes skip motor vehicles
  (https://tax.utah.gov/business/sales-tax/other-sales-tax/impacted-communities/ ,
  https://files.tax.utah.gov/tax/esu/history/history.pdf) and are removed. Utah's Coalville, North Logan, Mendon,
  Koosharem, Sevier County and Tooele County rows did not come through readably and are not in the picker.
- **One rate statewide**: Oklahoma cities and counties do not tax vehicles (68 O.S. §2106); Hawaii is now 4.712%
  (all four counties add 0.5%, https://tax.hawaii.gov/geninfo/countysurcharge/), was 4.5%.
- **Georgia, North Carolina, South Carolina**: Georgia's TAVT and North Carolina's highway use tax are charged on the
  dealer doc fee too (https://dor.georgia.gov/title-ad-valorem-tax-tavt-faq ,
  https://www.ncdot.gov/dmv/title-registration/taxes/Pages/default.aspx); that was missing. South Carolina's 5% capped
  at $500 was already right (https://www.scstatehouse.gov/code/t56c003.php). Many other states tax doc fees as well;
  those are not modelled yet.
- **Still on a state average**: Alabama (county and city automotive rates with no city-to-county map), Colorado (rate
  follows the districts of the registration address), Louisiana (rate per domicile, one page each), Alaska (borough
  taxes with caps) and other states with local vehicle tax not listed above. Arizona's Greenlee County is not in its table.
- **New York**: Publication 718 (effective March 2025) is still the current table. No change.
- **Washington**: typical rate 10.1% (Tax Foundation midyear 2026 average of 9.57% plus the 0.5% motor vehicle tax),
  and the 8% luxury motor vehicle tax above $102,000. Both date from January 2026 and were missing before.
  https://taxfoundation.org/data/all/state/2026-sales-tax-rates-midyear/ ,
  https://dor.wa.gov/taxes-rates/other-taxes/motor-vehicle-salesuse-tax ,
  https://dor.wa.gov/taxes-rates/other-taxes/luxury-motor-vehicle-tax ,
  https://dor.wa.gov/sites/default/files/2026-11/Q127_LSU-flyer-by-county.pdf
- **Ohio doc fee** typical $412 (was $250). **Secondary sources only**; the state page they quote would not open:
  https://www.donwood.com/documentary-fee and https://github.com/jclekkas/Odigos/pull/106 . Verify before relying on it.
- **Florida** county surtax note (up to 2%): https://edr.state.fl.us/Content/local-government/data/county-municipal/2027LDSSrates.pdf
- **Not done**: state average rates for January 2027 are not published yet; several other doc-fee caps look out of date
  (a later task); Washington's luxury taxes on boats and aircraft were not checked.
