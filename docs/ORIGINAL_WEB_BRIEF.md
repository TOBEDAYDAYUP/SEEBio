# SEEBIO — Full-Stack Biopharmaceutical Investment Intelligence Platform

## 1. Project Overview

Build a modern, professional, full-stack web application called **SEEBIO**, a biopharmaceutical investment intelligence and financial research platform designed to help investors understand the science, clinical development, market opportunity, competitive landscape, and financial fundamentals behind publicly traded pharmaceutical and biotechnology companies.

Build this project from scratch.

SEEBIO should not be another generic stock market dashboard, portfolio management application, or trading platform. It should be a specialized research platform that connects pharmaceutical assets, clinical trials, disease epidemiology, market demand, corporate financial performance, and investment-related quantitative analysis.

The fundamental philosophy of SEEBIO is:

**Understand the science. Understand the market. Understand the business.**

The platform should help users answer questions such as:

- What drugs does a pharmaceutical company currently sell?
- Which drugs are responsible for most of its revenue?
- What pharmaceutical assets are currently under development?
- What clinical development stage has each asset reached?
- Which indications and patient populations does each drug target?
- How large is the addressable patient population in the United States?
- How has the patient population changed over the past 10 years?
- How might the patient population change over the next 10 years?
- What approved and investigational drugs compete within the same indication?
- When are important patents and regulatory exclusivities expected to expire?
- What upcoming clinical, regulatory, and commercial events may materially affect the company?
- How diversified are the company's revenue sources?
- Can its emerging drug portfolio potentially offset declining sales from mature products?
- How financially sustainable is the company's current development strategy?
- How can clinical and epidemiological information be translated into commercial opportunity and financial scenarios?

SEEBIO should combine selected characteristics of professional financial terminals and pharmaceutical intelligence platforms while maintaining a modern, accessible, and intuitive user experience.

The primary competitive differentiation should be the integration of:

**Clinical Development → Disease Epidemiology → Future Patient Demand → Drug Competition → Commercial Opportunity → Corporate Financial Analysis**

Do not turn SEEBIO into a generic healthcare stock screener or another Yahoo Finance alternative.

---

# 2. Branding and Visual Identity

## 2.1 Brand Name

The official brand name is:

**SEEBIO**

The brand consists of two elements:

- SEE: observation, visibility, intelligence, and understanding.
- BIO: biotechnology, biopharmaceuticals, and life sciences.

The internal abbreviation is **SB**.

Use SEEBIO consistently throughout the application, documentation, metadata, and interface.

Do not use Cbio, CBIO, KnowBio, NoBio, or other alternative names.

## 2.2 Wordmark

The main wordmark must display:

**SEEBIO**

Use the following color treatment:

- SEE: white.
- BIO: teal green.

Both parts should use the same font, font size, weight, and baseline alignment. There should be no visible space between SEE and BIO.

The wordmark should feel modern, premium, minimalistic, professional, and appropriate for a financial intelligence company.

Avoid decorative fonts, excessive letter spacing, gradients, glowing text, or unnecessarily complex typography.

## 2.3 DNA Brand Icon

Use the attached DNA icon reference as the primary visual inspiration for the SEEBIO logo.

The icon should contain:

- Two symmetrical curved DNA strands.
- A central intersection.
- Four simple horizontal connecting bars.
- Rounded line ends.
- Consistent stroke width.
- A minimal geometric silhouette.
- A single teal-green color.
- No surrounding circle, square, or decorative background.
- No shadows or gradients.

Preserve the simplicity and recognizable appearance of the supplied reference.

Recreate the icon as a scalable SVG rather than relying exclusively on a raster screenshot.

The icon should remain recognizable at sizes as small as 16 × 16 pixels.

Create reusable brand assets for:

- Full horizontal logo: DNA icon + SEEBIO wordmark.
- Standalone DNA icon.
- Website favicon.
- Application icon.
- Loading indicator.
- Authentication page logo.
- Social sharing image.
- Dark and light background variants.

The main logo arrangement should place the DNA icon immediately to the left of the SEEBIO wordmark.

## 2.4 Brand Color Palette

The principal brand accent should be a deep teal green inspired by the attached DNA icon.

Use approximately the following design tokens as a starting point:

- Primary Brand Teal: `#0D9488`
- Primary Hover: `#14B8A6`
- Secondary Teal: `#2DD4BF`
- Muted Teal: `#134E4A`
- Main Background: `#0B1016`
- Sidebar Background: `#0D141D`
- Card Background: `#111B25`
- Elevated Card Background: `#16222E`
- Input Background: `#101923`
- Primary Text: `#F8FAFC`
- Secondary Text: `#94A3B8`
- Muted Text: `#64748B`
- Border: `#263341`
- Positive Financial Movement: `#22C55E`
- Negative Financial Movement: `#EF4444`
- Warning: `#F59E0B`
- Historical Data: `#60A5FA`
- Forecast Data: `#14B8A6`

The exact teal color can be refined to match the supplied DNA reference.

Use teal selectively for:

- Branding.
- Active navigation.
- Selected filters.
- Primary buttons.
- Forecast lines.
- Research highlights.
- Selected chart series.
- Interactive controls.

Do not apply teal to every card, heading, icon, or data point.

## 2.5 Typography

Use a clean professional sans-serif typeface.

Recommended fonts:

- Geist.
- Inter.
- IBM Plex Sans.
- SF Pro-inspired alternatives.

Use tabular numerals for:

- Financial ratios.
- Prices.
- Percentages.
- Revenue.
- Patient population.
- Clinical trial statistics.
- Scores.

The interface should have clear typographic hierarchy without unnecessarily oversized dashboard headings.

## 2.6 Brand Personality

The visual identity should feel:

- Professional.
- Analytical.
- Intelligent.
- Scientific.
- Financially sophisticated.
- Evidence-oriented.
- Premium.
- Calm and organized.
- Modern but not excessively futuristic.

Avoid:

- Meme-stock aesthetics.
- Cryptocurrency exchange aesthetics.
- Excessive neon effects.
- Excessive gradients.
- Cartoon-style illustrations.
- Generic AI-generated dashboard aesthetics.
- Overly decorative cards.
- Unnecessary marketing language inside research pages.

---

# 3. Product Positioning and Initial Coverage

## 3.1 Target Users

The primary target users include:

- Retail investors interested in pharmaceutical and biotechnology stocks.
- Financial analysts.
- Equity research students.
- Investment banking professionals.
- University finance and mathematics students.
- Independent pharmaceutical industry researchers.
- Biotechnology-focused investors.
- Portfolio managers researching pharmaceutical exposure.

The platform should make professional pharmaceutical research more accessible without oversimplifying the underlying science or financial analysis.

## 3.2 Initial Market Coverage

Focus initially on publicly traded companies listed on major North American stock exchanges, including:

- NASDAQ.
- NYSE.
- TSX, where relevant.

American Depositary Receipts may be included when appropriate.

The initial product should prioritize companies that already have commercially available pharmaceutical products.

Eventually, the platform should support approximately 100 commercial-stage biopharmaceutical companies, with additional clinical-stage biotechnology companies added in later development phases.

## 3.3 In-Scope Industries

Initial coverage:

- Traditional pharmaceutical companies.
- Commercial-stage biotechnology companies.
- Innovative pharmaceutical developers.
- Specialty pharmaceutical companies.
- Biopharmaceutical companies.
- Companies developing biologics.
- Companies developing gene and cell therapies.
- Companies developing small-molecule therapies.
- Companies with commercialized drugs and active development pipelines.

## 3.4 Industries to Exclude From the Initial MVP

Do not initially expand into:

- Hospitals.
- Healthcare insurance.
- Medical device manufacturers.
- Diagnostic laboratories.
- Medical imaging equipment.
- General healthcare service providers.
- Chemical suppliers.
- CROs.
- CDMOs.
- Medical software.
- General biotechnology equipment suppliers.

These industries may be supported later using independent analytical frameworks.

The initial product must focus on pharmaceutical assets and the companies that develop or commercialize them.

---

# 4. Technical Architecture

Use a modern, scalable, production-friendly full-stack architecture.

Recommended technology stack:

## Frontend

- Next.js with App Router.
- React.
- TypeScript.
- Tailwind CSS.
- shadcn/ui.
- Lucide icons.
- Recharts, Apache ECharts, or another suitable charting library.

## Backend

- Next.js server-side functionality.
- Server-side API routes.
- PostgreSQL.
- Supabase.
- Prisma or Drizzle ORM where appropriate.

## Authentication

Prepare the architecture for:

- Email and password authentication.
- Email verification.
- Google authentication if appropriate.
- Secure sessions.
- Password reset.
- User account management.

Authentication must not unnecessarily block access to the initial demonstration version.

## Deployment

Design the application to be deployable through Vercel.

Use environment variables for:

- Database credentials.
- External API credentials.
- Market data provider credentials.
- AI provider credentials.
- Authentication settings.

Never expose private API keys in frontend code.

## Data Architecture

Separate:

- Presentation layer.
- Data retrieval layer.
- Database layer.
- Data validation layer.
- Quantitative calculation layer.
- Forecasting layer.
- AI interpretation layer.

Create reusable data provider interfaces so that data sources can be replaced without rebuilding the frontend.

If external APIs are not yet available, implement clearly identified demonstration datasets and functional data-provider abstractions.

Do not represent simulated data as verified financial, scientific, or clinical information.

---

# 5. Core Information Architecture

SEEBIO should organize research around three interconnected entities:

1. Companies.
2. Drugs and pharmaceutical assets.
3. Diseases and indications.

The relationships between these entities should form the foundation of the entire application.

A company may:

- Own multiple pharmaceutical assets.
- Commercialize drugs developed by another company.
- License drugs from a partner.
- Share commercialization rights with another company.
- Develop multiple drugs targeting different therapeutic areas.

A drug may:

- Have multiple approved indications.
- Have additional investigational indications.
- Have different development stages across different indications.
- Have multiple clinical trials.
- Have multiple patents.
- Have different regulatory statuses across jurisdictions.
- Generate revenue in multiple geographic regions.

A disease may:

- Have multiple competing approved drugs.
- Have multiple late-stage investigational treatments.
- Have different patient subgroups.
- Have changing epidemiological trends.
- Have different treatment eligibility requirements.

Support navigation between all related entities.

For example:

Company → Drug → Indication → Competing Drug → Competitor Company → Clinical Trial → Upcoming Catalyst.

The user should never need to manually search again when a relevant entity is already displayed on a research page.

---

# 6. Global Application Layout

## 6.1 Application Shell

Create a desktop-first, responsive research workspace.

Use:

- Persistent left sidebar.
- Top navigation and global search bar.
- Main content area.
- Optional collapsible research context panel.
- Consistent page headers.
- Reusable data cards.
- Consistent chart containers.

The application should adapt to:

- Large desktop monitors.
- Laptops.
- Tablets.
- Mobile devices.

On smaller screens, collapse the sidebar into an accessible navigation menu.

## 6.2 Left Sidebar Navigation

Include the SEEBIO logo at the top.

Organize navigation into logical groups.

### Research

- Overview.
- Companies.
- Drugs.
- Diseases.
- Clinical Trials.
- Catalysts.

### Analysis

- Stock Screener.
- Market Opportunity.
- Compare.
- AI Research.

### Personal Workspace

- Watchlist.
- Saved Research.
- Alerts.

### Platform

- Methodology.
- Data Sources.
- Settings.

Use minimal Lucide icons.

The active page should have a subtle teal highlight, clear text contrast, and a restrained active-state indicator.

Allow the sidebar to collapse into an icon-only navigation rail.

## 6.3 Top Navigation

The top navigation bar should include:

- Global search.
- Current page context.
- Data update status where appropriate.
- Notification center.
- AI Research shortcut.
- User profile.
- Settings access.

The global search should support keyboard shortcuts, preferably `Cmd + K` or `Ctrl + K`.

---

# 7. Landing Page

Build a polished public-facing marketing homepage.

The landing page should clearly explain the product without requiring users to understand technical pharmaceutical terminology.

## 7.1 Header

Include:

- DNA icon.
- SEEBIO wordmark.
- Platform.
- Research.
- Methodology.
- Data Sources.
- Sign In.
- Launch Platform.

## 7.2 Hero Section

Suggested main headline:

**See beyond the stock.**

Supporting headline:

**Understand the science, clinical pipeline, market opportunity, and financial fundamentals behind biopharmaceutical companies.**

Additional description:

SEEBIO connects pharmaceutical development, disease intelligence, competitive positioning, and financial research in one accessible platform.

Primary CTA:

- Explore SEEBIO.

Secondary CTA:

- View Research Demo.

Use an elegant product dashboard preview on the right side of the hero section.

The preview should include:

- Company financial summary.
- Six-factor fundamental radar chart.
- Clinical pipeline visualization.
- Disease population forecast chart.
- Upcoming catalyst timeline.

The hero should communicate that this is a functional research product rather than a generic AI landing page.

## 7.3 Core Product Features

Display six major features:

- Company Intelligence.
- Drug and Clinical Pipeline Intelligence.
- Disease and Market Intelligence.
- Competitive Landscape.
- Catalyst Tracking.
- AI Research.

Each feature should have a short explanation and a relevant visual preview.

## 7.4 Research Workflow Section

Illustrate the connection between:

Company → Drug → Clinical Evidence → Patient Population → Market Opportunity → Financial Analysis.

Use a simple, professional workflow diagram.

## 7.5 Data Transparency Section

Explain that SEEBIO is designed around:

- Publicly available information.
- Source-linked research.
- Transparent methodologies.
- Clearly labeled estimates.
- Reproducible calculations.
- Responsible treatment of uncertainty.

## 7.6 Footer

Include:

- About SEEBIO.
- Platform.
- Methodology.
- Data Sources.
- Terms of Use.
- Privacy Policy.
- Disclaimers.
- Contact.

---

# 8. Main Overview Dashboard

Create a professional research dashboard that acts as the central entry point for the platform.

## 8.1 Dashboard Header

Include:

- Overview.
- Current date.
- Latest data synchronization status.
- Quick search.
- Customization controls where appropriate.

## 8.2 Biopharmaceutical Market Snapshot

Display relevant sector benchmarks and general market information.

Possible benchmarks include:

- NASDAQ Biotechnology Index.
- SPDR S&P Biotech ETF.
- iShares Biotechnology ETF.
- Pharmaceutical sector benchmarks.

Display:

- Current price.
- Daily percentage movement.
- Five-day movement.
- One-month movement.
- Year-to-date movement.

Use small sparkline charts.

Do not allow general stock market information to dominate the dashboard.

## 8.3 Upcoming Catalysts

Display upcoming important events, including:

- Phase I, II, and III clinical readouts.
- Topline clinical data.
- FDA regulatory decisions.
- PDUFA target dates.
- Advisory Committee meetings.
- New drug launches.
- Label expansions.
- Scientific conference presentations.
- Earnings releases.
- Patent-related events.
- Publicly disclosed licensing or commercial milestones.

Each event should display:

- Company.
- Ticker.
- Drug.
- Indication.
- Event type.
- Expected date or time range.
- Source.
- Date certainty.
- Event status.

Distinguish confirmed dates from estimated dates.

Do not treat a clinical trial completion date as a guaranteed results publication date.

## 8.4 Companies to Research

Display selected companies using compact professional cards.

Include:

- Company name.
- Ticker.
- Market capitalization.
- Primary therapeutic area.
- Commercial-stage or clinical-stage classification.
- Lead marketed drug.
- Lead pipeline asset.
- Next catalyst.
- SEEBIO Fundamental Score.
- Data coverage.

Avoid language suggesting that these are recommended stocks to buy.

## 8.5 Pipeline Heatmap

Create an interactive pipeline heatmap.

Rows:

- Companies.

Columns:

- Preclinical.
- Phase I.
- Phase I/II.
- Phase II.
- Phase II/III.
- Phase III.
- Regulatory Review.
- Approved.

Cells should display the number of relevant assets or asset-indication programs.

Allow users to click a cell to view the underlying programs.

## 8.6 Disease Opportunity Highlights

Display diseases with interesting epidemiological or market characteristics.

Possible fields:

- Estimated U.S. patient population.
- Historical growth.
- Projected 10-year population growth.
- Number of approved treatments.
- Number of late-stage investigational treatments.
- Forecast data coverage.

Clearly distinguish historical data from projected information.

## 8.7 Recent Research Developments

Display recent relevant developments such as:

- Positive or negative reported trial results.
- FDA approvals.
- Trial suspensions.
- Clinical program discontinuations.
- New commercial agreements.
- Significant revenue disclosures.
- Patent litigation developments.

AI may summarize verified developments, but every substantive summary must connect to underlying sources.

---

# 9. Companies Directory

Build a searchable, sortable, and filterable company directory.

## 9.1 Company Table

Include columns such as:

- Company name.
- Ticker.
- Exchange.
- Market capitalization.
- Share price.
- Daily percentage movement.
- Company stage.
- Primary therapeutic area.
- Annual revenue.
- Number of marketed drugs.
- Number of clinical-stage programs.
- Revenue concentration.
- Patent exposure.
- Next catalyst.
- SEEBIO Fundamental Score.
- Data coverage.

Allow users to customize visible columns.

Support both:

- Table view.
- Compact card view.

## 9.2 Filters

Include filters for:

- Market capitalization.
- Exchange.
- Country.
- Commercial-stage companies.
- Clinical-stage companies.
- Profitability.
- Revenue growth.
- Therapeutic area.
- Drug modality.
- Number of approved drugs.
- Number of Phase III programs.
- Upcoming catalysts.
- Revenue diversification.
- Patent expiration exposure.
- Financial strength.
- Pipeline strength.
- Market opportunity.
- SEEBIO Fundamental Score.
- Data coverage.

Allow multiple filters to be combined.

Support saving screening configurations.

## 9.3 Therapeutic Areas

Support categories including:

- Oncology.
- Immunology.
- Neurology.
- Psychiatry.
- Cardiovascular disease.
- Metabolic disease.
- Endocrinology.
- Infectious disease.
- Hematology.
- Ophthalmology.
- Respiratory disease.
- Rare diseases.
- Dermatology.
- Gastroenterology.
- Genetic disorders.

## 9.4 Drug Modalities

Support classifications including:

- Small molecules.
- Monoclonal antibodies.
- Bispecific antibodies.
- Antibody-drug conjugates.
- Gene therapies.
- Cell therapies.
- RNA therapeutics.
- Vaccines.
- Peptides.
- Other biologics.

---

# 10. Company Detail Page

The Company Detail Page should be one of the most comprehensive and polished sections of the entire platform.

Use a tabbed research layout rather than placing every module into one excessively long, unorganized page.

Suggested tabs:

- Overview.
- Financials.
- Products.
- Pipeline.
- Markets.
- Competition.
- Patents.
- Catalysts.
- Valuation.
- Sources.

## 10.1 Company Header

Display:

- Company logo where permitted.
- Company name.
- Ticker.
- Exchange.
- Current stock price.
- Daily change.
- Market capitalization.
- Headquarters.
- Company classification.
- Primary therapeutic areas.
- Website.
- Investor relations link.
- Watchlist button.
- Last updated date.

## 10.2 Stock Performance

Display an interactive stock price chart.

Support periods:

- 1D.
- 5D.
- 1M.
- 3M.
- 6M.
- YTD.
- 1Y.
- 5Y.
- Max, where data is available.

Support:

- Line chart.
- Candlestick chart where licensed OHLC data is available.
- Trading volume.
- Benchmark comparison.
- Clinical catalyst overlays.
- Earnings event overlays.
- Regulatory event overlays.

Allow users to click an event marker to view details.

Historical stock movement near a clinical or regulatory event should not automatically be described as being caused by that event.

Clearly label real-time, delayed, historical, or demonstration market data.

## 10.3 Company Overview

Display an evidence-grounded company description.

Include:

- Business model.
- Core therapeutic areas.
- Major commercial products.
- Development strategy.
- Principal revenue sources.
- Geographic exposure where available.
- Major partnerships.
- Key acquisitions.
- Main business risks.

Avoid unnecessary promotional descriptions.

## 10.4 Six-Factor Fundamental Score

Display a prominent six-dimensional radar chart.

The six dimensions must be:

1. Financial Strength.
2. Pipeline Strength.
3. Market Opportunity.
4. Competitive Position.
5. Revenue Diversification.
6. Patent Protection.

Display:

- Overall score out of 100.
- Individual dimension scores.
- Data coverage percentage.
- Model version.
- Last updated date.
- Link to scoring methodology.

Each radar chart axis should be clickable or expandable.

When a user selects a dimension, display:

- Underlying metrics.
- Calculation methodology.
- Weights.
- Relevant source references.
- Missing data.
- Important limitations.

Do not present this score as a Buy Score.

## 10.5 Revenue Composition

Create a detailed breakdown of company revenue.

Display:

- Total revenue.
- Product revenue.
- Licensing revenue.
- Collaboration revenue.
- Royalty revenue.
- Other revenue where applicable.

Use:

- Stacked bar charts.
- Donut charts.
- Historical product revenue charts.
- Year-over-year growth charts.

For each major drug, display:

- Annual revenue.
- Quarterly revenue.
- Year-over-year growth.
- Percentage of total company revenue.
- Revenue reporting geography.
- Whether revenue is directly reported or estimated.

Include revenue concentration metrics such as:

- Largest product contribution.
- Top three product contribution.
- Top five product contribution.
- Herfindahl-Hirschman Index for revenue concentration, where appropriate.

Do not invent individual drug revenue when the company does not disclose it.

## 10.6 Commercial Product Portfolio

Display marketed drugs in an interactive table.

Fields:

- Brand name.
- Generic name.
- Manufacturer or commercial rights holder.
- Mechanism of action.
- Approved indications.
- FDA approval date.
- Product revenue.
- Revenue growth.
- Patent status.
- Regulatory exclusivity.
- Main competitors.
- Geographic availability where relevant.

Clicking a drug should open its detailed Drug Intelligence page.

## 10.7 Research and Development Pipeline

Create an interactive clinical pipeline visualization.

Rows:

- Drug or asset.
- Indication.

Columns:

- Discovery.
- Preclinical.
- Phase I.
- Phase II.
- Phase III.
- Regulatory Review.
- Approved.

Support combined clinical phases where applicable.

An asset targeting multiple indications must have separate development tracks.

Include:

- Drug modality.
- Mechanism of action.
- Trial identifiers.
- Current development stage.
- Trial status.
- Clinical program status.
- Next expected milestone.
- Sponsor.
- Development partner.

Distinguish between:

- Trial completed.
- Trial terminated.
- Trial suspended.
- Trial withdrawn.
- Results reported.
- Program discontinued.
- Development ongoing.
- Regulatory application submitted.
- Regulatory approval granted.

Clinical trial completion must not automatically imply clinical success.

## 10.8 Pipeline Development Timeline

Display a chronological timeline of important historical events.

Examples:

- Drug discovery announcement.
- IND-related developments.
- Phase I initiation.
- Phase I results.
- Phase II initiation.
- Phase II results.
- Phase III initiation.
- Phase III readout.
- NDA or BLA submission.
- FDA acceptance.
- Regulatory decision.
- Commercial launch.
- Additional indication approval.

Every event should display a source and date status.

## 10.9 Disease Exposure

Show the diseases and indications that contribute to the company's existing or potential business.

Display:

- Existing commercial exposure.
- Investigational exposure.
- Estimated patient population.
- Historical disease trends.
- Projected patient demand.
- Competitive intensity.
- Revenue contribution where reported.
- Potential dependence on a specific therapeutic area.

Use horizontal bar charts or a treemap where appropriate.

## 10.10 Competitive Landscape

Display competitors at two levels:

### Company-level competition

- Competing pharmaceutical companies.
- Overlapping therapeutic areas.
- Competing drug portfolios.

### Drug-level competition

- Competing approved therapies.
- Investigational competitors.
- Drug mechanism.
- Indication overlap.
- Development stage.
- Approval status.
- Market share where reliable data exists.
- Commercial differentiation.

Do not assume that drugs with similar mechanisms necessarily compete for identical patient populations.

## 10.11 Patent and Exclusivity Overview

Display:

- Patent number.
- Patent type.
- Associated drug.
- Jurisdiction.
- Listed expiration date.
- Regulatory exclusivity period.
- Relevant public litigation.
- Public settlement agreements.
- Disclosed generic or biosimilar entry dates.

Create a patent exposure timeline.

Where sufficient data exists, calculate the proportion of current drug revenue associated with products facing potential loss of exclusivity within:

- 1 year.
- 3 years.
- 5 years.
- 10 years.

Patent expiration, regulatory exclusivity expiration, and actual generic or biosimilar market entry are different events and must be represented separately.

If settlement terms are not public, display:

**Settlement terms not publicly disclosed.**

Do not guess confidential terms.

## 10.12 Financial Overview

Include comprehensive financial information:

### Income Statement

- Revenue.
- Gross profit.
- Gross margin.
- Research and development expense.
- Selling, general, and administrative expense.
- Operating income.
- Operating margin.
- Net income.
- EPS.

### Balance Sheet

- Cash and cash equivalents.
- Short-term investments.
- Total current assets.
- Total current liabilities.
- Long-term debt.
- Total liabilities.
- Shareholders' equity.

### Cash Flow

- Operating cash flow.
- Capital expenditure.
- Free cash flow.
- Financing cash flow.
- Acquisition expenditure.
- Dividend payments.
- Share repurchases.

### Financial Ratios

- Current ratio.
- Quick ratio.
- Debt-to-equity ratio.
- Net debt.
- Interest coverage.
- Return on assets.
- Return on equity.
- Operating margin.
- Net profit margin.
- R&D expense as a percentage of revenue.

For clinical-stage companies, include:

- Cash burn.
- Estimated cash runway.
- Financing activity.
- Share dilution.
- Existing debt obligations.

Cash runway calculations must disclose the historical burn-rate period and assumptions.

## 10.13 Financial Trend Charts

Include:

- Revenue over time.
- Operating income over time.
- Net income over time.
- EPS over time.
- R&D expense over time.
- Operating cash flow.
- Free cash flow.
- Cash and debt comparison.
- Shares outstanding over time.

Support annual and quarterly views.

## 10.14 Valuation Snapshot

Display:

- Trailing P/E.
- Forward P/E.
- Price-to-sales.
- EV/Sales.
- EV/EBITDA.
- Price-to-book.
- Price-to-free-cash-flow.
- Dividend yield.
- Market capitalization.
- Enterprise value.

For companies with negative earnings, display P/E as not meaningful where appropriate.

Identify whether forward financial figures come from:

- Management guidance.
- External consensus estimates.
- SEEBIO quantitative models.
- User-defined assumptions.

Never combine them without clear labeling.

## 10.15 Key Research Risks

Organize risks into structured categories:

- Financial risk.
- Clinical development risk.
- Regulatory risk.
- Product concentration risk.
- Patent expiration risk.
- Competitive risk.
- Commercialization risk.
- Reimbursement risk.
- Financing and dilution risk.
- Manufacturing or supply risk.

AI may summarize disclosed risks but must distinguish company-reported risks from model-generated analytical interpretations.

---

# 11. Drug Intelligence Page

Build a dedicated research page for every marketed or investigational pharmaceutical asset.

## 11.1 Drug Header

Display:

- Brand name.
- Generic name.
- Development code.
- Drug owner.
- Development partners.
- Commercial rights holders.
- Drug modality.
- Mechanism of action.
- Approval status.
- Current development status.
- Primary indications.

Support alternative names, acquired company names, and historical development codes.

## 11.2 Drug Overview

Provide a concise research-oriented explanation of:

- What the drug is.
- Its biological target.
- Its mechanism of action.
- Its approved use or investigational purpose.
- Its development and commercialization status.

Avoid providing personalized treatment guidance.

## 11.3 Indication Table

For every indication, display:

- Disease.
- Patient subgroup.
- Development stage.
- Regulatory status.
- Clinical program status.
- Trial identifiers.
- Approval date where applicable.
- Next milestone.

A single drug may simultaneously be approved for one indication and undergoing Phase III trials for another.

Do not display one universal clinical phase when multiple indication-specific phases exist.

## 11.4 Clinical Development Timeline

Create an interactive development timeline.

Display:

- Trial initiation.
- Enrollment status.
- Primary completion.
- Study completion.
- Results publication.
- Regulatory submission.
- Approval or rejection.
- Commercial launch.

Use different visual treatments for:

- Historical completed events.
- Confirmed future events.
- Estimated future events.
- Unscheduled events.

## 11.5 Clinical Evidence Summary

Display structured information from publicly reported clinical results.

Include when available:

- Study design.
- Study phase.
- Enrollment.
- Treatment group.
- Control group.
- Randomization.
- Blinding.
- Primary endpoints.
- Secondary endpoints.
- Reported endpoint results.
- Statistical significance.
- Effect size.
- Confidence intervals.
- Adverse event summaries.
- Follow-up duration.
- Study limitations.

Distinguish:

- Peer-reviewed results.
- Company press release results.
- Conference abstracts.
- Registered trial results.
- Preliminary or interim results.

Do not invent missing clinical statistics.

Do not claim that a drug is clinically superior based solely on separate trials with different patient populations, endpoints, or study designs.

## 11.6 Commercial Performance

For marketed products, display:

- Annual sales.
- Quarterly sales.
- Historical sales growth.
- Geographic sales distribution.
- Revenue contribution to the owning company.
- Reported prescription volume where available.
- Commercial launch timeline.

Include comparisons with competing drugs where comparable data exists.

## 11.7 Drug Competition

Display a competitor comparison table containing:

- Drug name.
- Company.
- Approved indications.
- Patient population.
- Drug modality.
- Mechanism of action.
- Regulatory status.
- Administration route.
- Treatment frequency.
- Commercial status.
- Reported revenue.
- Patent or exclusivity status.

Where reliable data is available, include relevant differences in labeling, trial design, dosing requirements, and commercial positioning.

Avoid unsupported statements claiming one drug is universally better.

## 11.8 Patent and Regulatory Protection

Display all relevant public information about:

- Listed patents.
- Regulatory exclusivity.
- Expected expiration.
- Patent litigation.
- Public settlements.
- Generic approvals.
- Biosimilar approvals.
- Expected or publicly disclosed entry dates.

## 11.9 Market Opportunity

Connect the drug to its target disease and patient population.

Display:

- Total disease population.
- Diagnosed population.
- Eligible population.
- Estimated treated population.
- Potential commercial addressable population.
- Current and potential competing treatments.
- Market opportunity scenarios.

Allow users to navigate directly to the relevant Disease Intelligence page.

---

# 12. Clinical Trials Intelligence

Create a dedicated Clinical Trials page.

## 12.1 Trial Search

Users should be able to search by:

- NCT identifier.
- Drug name.
- Sponsor.
- Company ticker.
- Disease.
- Clinical phase.
- Trial status.
- Therapeutic area.
- Geographic region.

## 12.2 Clinical Trial Records

Display:

- NCT identifier.
- Official title.
- Brief title.
- Sponsor.
- Collaborators.
- Intervention.
- Indication.
- Clinical phase.
- Study type.
- Enrollment.
- Recruitment status.
- Study start date.
- Primary completion date.
- Study completion date.
- Last update date.
- Results availability.
- Primary and secondary endpoints.
- Source link.

Include direct links to the original registered trial.

## 12.3 Trial History

Where historical records are available, track changes over time, including:

- Changes in enrollment targets.
- Changes in expected completion dates.
- Changes in recruitment status.
- Changes in endpoints.
- Results publication.
- Trial termination.
- Sponsor changes.

Display these changes as factual record updates.

Do not automatically interpret a change in trial schedule or enrollment as evidence of success or failure.

## 12.4 Clinical Trial Detail Page

Each trial should have its own detailed page.

Include:

- Trial overview.
- Study design.
- Timeline.
- Intervention groups.
- Outcome measures.
- Eligibility summary.
- Reported results.
- Safety results.
- Publications.
- Related drug.
- Related company.
- Related disease.
- Source history.

Only use publicly available aggregate clinical information.

There is no need to collect or store identifiable patient-level medical records.

---

# 13. Disease and Indication Intelligence

This is a central differentiating feature of SEEBIO and should receive substantial development attention.

Create dedicated research pages for diseases and pharmaceutical indications.

## 13.1 Disease Overview

Include:

- Disease name.
- Alternative names.
- Disease classification.
- Therapeutic area.
- Short clinical description.
- Relevant patient subgroups.
- Common epidemiological characteristics.
- Existing treatment landscape.

## 13.2 Epidemiological Data

Distinguish clearly between:

- Prevalence.
- Incidence.
- Diagnosed population.
- Undiagnosed population.
- Eligible patient population.
- Treated patient population.
- Mortality.
- Survival rates.
- Disease progression.

Do not use these metrics interchangeably.

Prioritize U.S. data during the initial development phase.

Global and country-specific datasets may be added later.

## 13.3 Historical Disease Population

Display historical disease population estimates over approximately the previous 10 years, where reliable data exists.

Include:

- Total estimated patients.
- Annual incidence.
- Prevalence rate.
- Age distribution.
- Historical growth.
- Diagnostic trends.
- Geographic context.

Use line charts with a clear distinction between:

- Directly observed data.
- Published estimates.
- Model-derived historical estimates.

Do not fabricate missing historical years simply to create a continuous chart.

If interpolation is performed, label it explicitly.

## 13.4 Ten-Year Disease Demand Forecast

This should be one of the signature features of SEEBIO.

Build a quantitative disease population and demand forecasting module.

The forecast should estimate how the relevant patient population may change over the next 10 years.

Potential model inputs:

- Current disease prevalence.
- Historical disease prevalence.
- Historical incidence.
- U.S. population growth.
- Age distribution.
- Population aging.
- Age-specific incidence rates.
- Age-specific prevalence rates.
- Mortality.
- Survival improvement.
- Diagnostic rates.
- Changes in disease awareness.
- Epidemiological research projections.
- Changes in relevant risk factors.
- Treatment availability where relevant.

Do not force every disease into the same simplistic growth formula.

Support different model types depending on data availability.

Potential models include:

- Constant growth model.
- Linear trend.
- Exponential trend.
- Cohort-based population model.
- Age-adjusted prevalence model.
- Incidence and mortality stock-flow model.
- Weighted research consensus model.
- User-defined scenario model.

The initial MVP may use simpler deterministic models, but the architecture should support increasingly sophisticated forecasting methods.

## 13.5 Forecast Visualization

Display approximately:

- Previous 10 years of historical data.
- Current baseline year.
- Next 10 years of projections.

The chart should include:

- Solid line for historical observations.
- Dashed line for projections.
- A vertical divider separating historical and projected periods.
- Bear or low-growth scenario.
- Base scenario.
- Bull or high-growth scenario.
- Shaded scenario range.

Do not label a scenario range as a statistical confidence interval unless it has been calculated using an appropriate statistical method.

Example summary metrics:

- Current estimated patient population.
- Projected patient population in 5 years.
- Projected patient population in 10 years.
- Estimated 10-year growth.
- Compound annual growth rate.
- Data coverage.
- Forecast model version.
- Last updated date.

## 13.6 Forecast Methodology Panel

Include an expandable panel showing:

- Input data.
- Source references.
- Model type.
- Assumptions.
- Calculation formulas.
- Scenario parameters.
- Model limitations.

Users should be able to understand why the forecast produces