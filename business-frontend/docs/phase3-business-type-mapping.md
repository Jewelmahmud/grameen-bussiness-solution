# Phase 3: mapping of the old business types

Generated from `business-backend/schemas/data/legacy-business-type-map.json` (taxonomy 1.1.0). Do not edit by hand: change the JSON and run `node scripts/generateMappingReview.js` in `business-backend`.

195 old types: 99 exact, 61 close, 26 uncertain, 9 fallback (General). Matching is by English name. Existing businesses keep their features whatever this table says; it decides the starting packs and modules of businesses created from now on.

## Uncertain (26): please decide

| Old business type | Sub-industry | Taxonomy type | Confidence | Note |
|---|---|---|---|---|
| AI-Based Services | Professional, business & creative services | IT service providers | uncertain | No AI type in the taxonomy. |
| Animation & VFX | Professional, business & creative services | Content production agencies | uncertain | Could also be Production houses (events and media). |
| Bamboo Products | Manufacturing, industrial production & factories | - | uncertain | Maker or seller? Manufacturing if the owner produces, retail if only sells. |
| Building Materials | Wholesale, distribution & import/export | Building material wholesalers | uncertain | Wholesale or a retail hardware shop? Wholesale has no POS pack by default. |
| Building Materials Supply | Wholesale, distribution & import/export | Building material wholesalers | uncertain | Wholesale or a retail hardware shop? Wholesale has no POS pack by default. |
| Cattle Feed Production | Livestock, poultry, fisheries & aquaculture | Animal feed businesses | uncertain | A feed factory would be Manufacturing. |
| Curtain & Upholstery | Retail, supermarkets & online commerce | Furniture and home appliance shops | uncertain | Could be Tailoring (personal services). |
| Dairy Milk Supply | Livestock, poultry, fisheries & aquaculture | Dairy farms | uncertain | Milk trading; dairy processing is under food processing. |
| Drone Services | Professional, business & creative services | - | uncertain | No drone type in the taxonomy. |
| Fish Market | Retail, supermarkets & online commerce | - | uncertain | A fish shop sells over a counter (retail); a fish trader would be Fisheries and fish trading. |
| Generator Sales | Automotive, machinery, equipment & rental services | Industrial equipment dealers | uncertain | Could be electrical equipment retail. |
| Handicrafts | Retail, supermarkets & online commerce | - | uncertain | Seller (retail) or maker (manufacturing)? |
| Handloom | Manufacturing, industrial production & factories | Textile manufacturing | uncertain | Weaver (manufacturing) or cloth seller (retail)? |
| Hardware Store | Retail, supermarkets & online commerce | - | uncertain | The taxonomy has no hardware shop; building material wholesalers are under wholesale. |
| Herbal Store | Pharmacy, healthcare retail & medical supplies | - | uncertain | Herbal products with expiry dates: pharmacy packs fit, but it is not a medicine shop. |
| Honey & Beekeeping | Agriculture, farming & plantation | - | uncertain | No beekeeping type; closest is agriculture. |
| Hospital | Healthcare, clinics & medical services | Private clinics | uncertain | Hospitals were removed from the taxonomy (owner, v1.1.0); mapped to clinics. |
| Ice Cream Factory | Food processing, agricultural processing & cold chain | Frozen food manufacturing | uncertain | Factory, not an ice cream shop. |
| Juice Production | Manufacturing, industrial production & factories | Food and beverage manufacturing | uncertain | Juice shop (restaurant) or producer? |
| Mushroom Farming | Agriculture, farming & plantation | Vegetable farming | uncertain | No mushroom type. |
| Pharmaceuticals | Manufacturing, industrial production & factories | Pharmaceutical manufacturing | uncertain | Manufacturer (manufacturing) or distributor (pharmacy, wholesale)? |
| Print on Demand | Retail, supermarkets & online commerce | E-commerce businesses | uncertain | Online seller of printed goods; could be a printing business. |
| Printing Shop | Professional, business & creative services | - | uncertain | Cross-industry type "Printing press": manufacturing or professional services. |
| Repair Shop | Electronics, technology & telecommunications retail | Electronics repair workshops | uncertain | Cross-industry type: electronics or automotive repair. |
| Super Shop | Retail, supermarkets & online commerce | Supermarkets and hypermarkets | uncertain | A small super shop would get the supermarket extras (batch/expiry, dealer, HR): is that wanted, or Grocery shops? |
| Watch Shop | Retail, supermarkets & online commerce | - | uncertain | A luxury watch shop would be Jewellery and luxury goods (planned). |

## Fallback to General (9): sub-industry is hidden at sign-up or no type fits

| Old business type | Sub-industry | Taxonomy type | Confidence | Note |
|---|---|---|---|---|
| Brickfield | General business (Universal ERP) | - | fallback | Belongs to Natural resources & extraction, which is hidden at sign-up (status future); kept in General until that industry is supported. |
| EV Charging Station | General business (Universal ERP) | - | fallback | Belongs to Utilities & energy, which is hidden at sign-up (status future); kept in General until that industry is supported. |
| NGO Services | General business (Universal ERP) | - | fallback | The taxonomy recommends a nonprofit and donor pack (nonprofit_donor, not built). |
| Plastic Waste Management | General business (Universal ERP) | - | fallback | Belongs to Natural resources & environmental businesses, which is hidden at sign-up (status future); kept in General until that industry is supported. |
| Recycling Plant | General business (Universal ERP) | - | fallback | Belongs to Natural resources & environmental businesses, which is hidden at sign-up (status future); kept in General until that industry is supported. |
| Solar Energy Business | General business (Universal ERP) | - | fallback | Belongs to Utilities & energy, which is hidden at sign-up (status future); kept in General until that industry is supported. |
| Waste Management | General business (Universal ERP) | - | fallback | Belongs to Natural resources & environmental businesses, which is hidden at sign-up (status future); kept in General until that industry is supported. |
| Water Purification | General business (Universal ERP) | - | fallback | Belongs to Natural resources & environmental businesses (water treatment), which is hidden at sign-up (status future); kept in General until that industry is supported. |
| Water Supply Systems | General business (Universal ERP) | - | fallback | Belongs to Utilities & energy / Natural resources, which is hidden at sign-up (status future); kept in General until that industry is supported. |

## All mappings

| Old business type | Sub-industry | Taxonomy type | Confidence | Note |
|---|---|---|---|---|
| Agricultural Machine Rental | Automotive, machinery, equipment & rental services | Agricultural machinery rental | exact |  |
| Agricultural Supplies | Agriculture, farming & plantation | Agricultural input suppliers | exact |  |
| Agro Processing | Food processing, agricultural processing & cold chain | - | close |  |
| AI-Based Services | Professional, business & creative services | IT service providers | uncertain | No AI type in the taxonomy. |
| Animation & VFX | Professional, business & creative services | Content production agencies | uncertain | Could also be Production houses (events and media). |
| App Development | Professional, business & creative services | Software development companies | close |  |
| Architecture Firm | Professional, business & creative services | Architecture firms | exact |  |
| Art Supply Store | Retail, supermarkets & online commerce | Bookshops and stationery shops | close |  |
| Auto Parts Store | Automotive, machinery, equipment & rental services | Spare parts retailers | exact |  |
| Auto Rickshaw Business | Transportation, logistics, fleet & mobility | Passenger transportation | close |  |
| Baby Products Store | Retail, supermarkets & online commerce | - | close |  |
| Bag & Luggage | Retail, supermarkets & online commerce | - | close |  |
| Bakery | Restaurant, food & beverage services | Bakeries | exact |  |
| Bamboo Products | Manufacturing, industrial production & factories | - | uncertain | Maker or seller? Manufacturing if the owner produces, retail if only sells. |
| Battery Shop | Automotive, machinery, equipment & rental services | Tyre and battery shops | exact |  |
| Beauty Parlour | Personal care, lifestyle & household services | Beauty salons | exact |  |
| Beef Fattening | Livestock, poultry, fisheries & aquaculture | Cattle farms | close |  |
| Bicycle Shop | Retail, supermarkets & online commerce | - | close |  |
| Bookstore | Retail, supermarkets & online commerce | Bookshops and stationery shops | exact |  |
| Boutique | Retail, supermarkets & online commerce | Clothing and fashion shops | exact |  |
| BPO Service | Professional, business & creative services | Outsourcing and BPO companies | exact |  |
| Brickfield | General business (Universal ERP) | - | fallback | Belongs to Natural resources & extraction, which is hidden at sign-up (status future); kept in General until that industry is supported. |
| Building Materials | Wholesale, distribution & import/export | Building material wholesalers | uncertain | Wholesale or a retail hardware shop? Wholesale has no POS pack by default. |
| Building Materials Supply | Wholesale, distribution & import/export | Building material wholesalers | uncertain | Wholesale or a retail hardware shop? Wholesale has no POS pack by default. |
| Bus Service | Transportation, logistics, fleet & mobility | Bus operators | exact |  |
| Cafe | Restaurant, food & beverage services | Coffee shops and tea stalls | close |  |
| Café | Restaurant, food & beverage services | Coffee shops and tea stalls | close |  |
| Cargo Shipping | Transportation, logistics, fleet & mobility | Shipping and maritime transport | close |  |
| Catering Service | Restaurant, food & beverage services | Catering businesses | exact |  |
| Cattle Feed Production | Livestock, poultry, fisheries & aquaculture | Animal feed businesses | uncertain | A feed factory would be Manufacturing. |
| CCTV & Security | Electronics, technology & telecommunications retail | CCTV and security equipment businesses | exact |  |
| Cement Factory | Manufacturing, industrial production & factories | Cement manufacturing | exact |  |
| Clinic | Healthcare, clinics & medical services | Private clinics | exact |  |
| Clothing Store | Retail, supermarkets & online commerce | Clothing and fashion shops | exact |  |
| Coaching Center | Education, training & research | Coaching centers | exact |  |
| Cold Storage | Food processing, agricultural processing & cold chain | Cold storage facilities | exact |  |
| Computer Shop | Electronics, technology & telecommunications retail | Computer and laptop shops | exact |  |
| Construction Firm | Construction, engineering & infrastructure | Building construction companies | close |  |
| Convenience Store | Retail, supermarkets & online commerce | Convenience stores | exact |  |
| Cosmetics Shop | Retail, supermarkets & online commerce | Cosmetics and beauty product shops | exact |  |
| Cosmetics Store | Retail, supermarkets & online commerce | Cosmetics and beauty product shops | exact |  |
| Courier Service | Transportation, logistics, fleet & mobility | Courier services | exact |  |
| Crop Farming | Agriculture, farming & plantation | Crop farming | exact |  |
| Curtain & Upholstery | Retail, supermarkets & online commerce | Furniture and home appliance shops | uncertain | Could be Tailoring (personal services). |
| Cybersecurity | Professional, business & creative services | IT service providers | close |  |
| Dairy Farm | Livestock, poultry, fisheries & aquaculture | Dairy farms | exact |  |
| Dairy Milk Supply | Livestock, poultry, fisheries & aquaculture | Dairy farms | uncertain | Milk trading; dairy processing is under food processing. |
| Dental Clinic | Healthcare, clinics & medical services | Dental clinics | exact |  |
| Department Store | Retail, supermarkets & online commerce | Department stores | exact |  |
| Diagnostic Center | Healthcare, clinics & medical services | Diagnostic centers | exact |  |
| Digital Products | Retail, supermarkets & online commerce | E-commerce businesses | close |  |
| Drone Services | Professional, business & creative services | - | uncertain | No drone type in the taxonomy. |
| Dropshipping | Retail, supermarkets & online commerce | E-commerce businesses | close |  |
| Duck Farming | Livestock, poultry, fisheries & aquaculture | Duck farms | exact |  |
| E-Learning Platform | Education, training & research | Online learning platforms | exact |  |
| Electrical Store | Electronics, technology & telecommunications retail | Electrical equipment shops | exact |  |
| Electronics Assembly | Manufacturing, industrial production & factories | Electronics manufacturing | close |  |
| Electronics Shop | Electronics, technology & telecommunications retail | Electronics retailers | exact |  |
| Electronics Store | Electronics, technology & telecommunications retail | Electronics retailers | exact |  |
| EV Charging Station | General business (Universal ERP) | - | fallback | Belongs to Utilities & energy, which is hidden at sign-up (status future); kept in General until that industry is supported. |
| Event Management | Events, entertainment, media & recreation | Event management companies | exact |  |
| F-Commerce | Retail, supermarkets & online commerce | Social commerce and F-commerce | exact |  |
| Fast Food | Restaurant, food & beverage services | Fast-food restaurants | exact |  |
| Fertilizer Business | Agriculture, farming & plantation | Fertilizer businesses | exact |  |
| Fertilizer Shop | Agriculture, farming & plantation | Fertilizer businesses | exact |  |
| Fish Farming | Livestock, poultry, fisheries & aquaculture | Fish farms | exact |  |
| Fish Feed Mill | Livestock, poultry, fisheries & aquaculture | Animal feed businesses | close |  |
| Fish Feed Production | Livestock, poultry, fisheries & aquaculture | Animal feed businesses | close |  |
| Fish Market | Retail, supermarkets & online commerce | - | uncertain | A fish shop sells over a counter (retail); a fish trader would be Fisheries and fish trading. |
| Flour Mill | Food processing, agricultural processing & cold chain | Flour mills | exact |  |
| Flower Shop | Retail, supermarkets & online commerce | - | close |  |
| Food Delivery | Restaurant, food & beverage services | Food delivery businesses | exact |  |
| Footwear Store | Retail, supermarkets & online commerce | Footwear shops | exact |  |
| Fruit Orchard | Agriculture, farming & plantation | Fruit farming | exact |  |
| Fruit Shop | Retail, supermarkets & online commerce | - | close |  |
| Furniture Manufacturing | Manufacturing, industrial production & factories | Furniture manufacturing | exact |  |
| Furniture Shop | Retail, supermarkets & online commerce | Furniture and home appliance shops | exact |  |
| Furniture Store | Retail, supermarkets & online commerce | Furniture and home appliance shops | exact |  |
| Garments (RMG) | Manufacturing, industrial production & factories | Garments manufacturing | exact |  |
| General Store | Retail, supermarkets & online commerce | General stores | exact |  |
| Generator Sales | Automotive, machinery, equipment & rental services | Industrial equipment dealers | uncertain | Could be electrical equipment retail. |
| Gift Shop | Retail, supermarkets & online commerce | - | close |  |
| Goat Farming | Livestock, poultry, fisheries & aquaculture | Goat and sheep farms | exact |  |
| Graphics Design | Professional, business & creative services | Graphic design studios | exact |  |
| Grocery Shop | Retail, supermarkets & online commerce | Grocery shops | exact |  |
| Grocery Store | Retail, supermarkets & online commerce | Grocery shops | exact |  |
| Guest House | Hotel, accommodation, tourism & travel | Guest houses | exact |  |
| Handicrafts | Retail, supermarkets & online commerce | - | uncertain | Seller (retail) or maker (manufacturing)? |
| Handloom | Manufacturing, industrial production & factories | Textile manufacturing | uncertain | Weaver (manufacturing) or cloth seller (retail)? |
| Hardware Store | Retail, supermarkets & online commerce | - | uncertain | The taxonomy has no hardware shop; building material wholesalers are under wholesale. |
| Herbal Store | Pharmacy, healthcare retail & medical supplies | - | uncertain | Herbal products with expiry dates: pharmacy packs fit, but it is not a medicine shop. |
| Home Appliances | Electronics, technology & telecommunications retail | Home appliance retailers | exact |  |
| Home Cleaning | Personal care, lifestyle & household services | Home cleaning services | exact |  |
| Home Decor | Retail, supermarkets & online commerce | - | close |  |
| Honey & Beekeeping | Agriculture, farming & plantation | - | uncertain | No beekeeping type; closest is agriculture. |
| Hospital | Healthcare, clinics & medical services | Private clinics | uncertain | Hospitals were removed from the taxonomy (owner, v1.1.0); mapped to clinics. |
| Hotel | Hotel, accommodation, tourism & travel | Hotels | exact |  |
| Human Hauler | Transportation, logistics, fleet & mobility | Passenger transportation | close |  |
| Ice Cream Factory | Food processing, agricultural processing & cold chain | Frozen food manufacturing | uncertain | Factory, not an ice cream shop. |
| Interior Design | Construction, engineering & infrastructure | Interior design and fit-out companies | exact |  |
| IoT Solutions | Professional, business & creative services | IT service providers | close |  |
| IT Training Center | Education, training & research | Computer training institutes | exact |  |
| IT Training Institute | Education, training & research | Computer training institutes | exact |  |
| Jewellery Shop | Jewellery, precious metals & luxury goods | Gold jewellery shops | close |  |
| Jewelry Shop | Jewellery, precious metals & luxury goods | Gold jewellery shops | close |  |
| Juice Production | Manufacturing, industrial production & factories | Food and beverage manufacturing | uncertain | Juice shop (restaurant) or producer? |
| Kids Clothing | Retail, supermarkets & online commerce | Clothing and fashion shops | exact |  |
| Kitchenware Store | Retail, supermarkets & online commerce | Furniture and home appliance shops | close |  |
| Language Center | Education, training & research | Language training centers | exact |  |
| Laundry Service | Personal care, lifestyle & household services | Laundry services | exact |  |
| Leather Processing | Manufacturing, industrial production & factories | Leather and footwear manufacturing | close |  |
| Meat Shop | Retail, supermarkets & online commerce | - | close |  |
| Medical Equipment | Pharmacy, healthcare retail & medical supplies | Medical equipment suppliers | exact |  |
| Medical Equipment Supply | Pharmacy, healthcare retail & medical supplies | Medical equipment suppliers | exact |  |
| Mobile Servicing | Electronics, technology & telecommunications retail | Mobile servicing and repair shops | exact |  |
| Mobile Shop | Electronics, technology & telecommunications retail | Mobile phone shops | exact |  |
| Motorcycle Shop | Automotive, machinery, equipment & rental services | Motorcycle dealerships | close |  |
| Multivendor Marketplace | Retail, supermarkets & online commerce | Multichannel retailers | close |  |
| Mushroom Farming | Agriculture, farming & plantation | Vegetable farming | uncertain | No mushroom type. |
| Musical Instruments | Retail, supermarkets & online commerce | - | close |  |
| NGO Services | General business (Universal ERP) | - | fallback | The taxonomy recommends a nonprofit and donor pack (nonprofit_donor, not built). |
| Oil Shop | Retail, supermarkets & online commerce | - | close |  |
| Online Grocery Delivery | Retail, supermarkets & online commerce | E-commerce businesses | close |  |
| Online Pharmacy | Pharmacy, healthcare retail & medical supplies | Retail pharmacies (medicine shops) | close |  |
| Online Store | Retail, supermarkets & online commerce | E-commerce businesses | exact |  |
| Online Tutoring | Education, training & research | Private tuition centers | close |  |
| Optical Shop | Pharmacy, healthcare retail & medical supplies | Optical shops and eyewear retailers | exact |  |
| Packaging Industry | Manufacturing, industrial production & factories | Packaging factories | exact |  |
| Paint Store | Retail, supermarkets & online commerce | - | close |  |
| Pest Control | Personal care, lifestyle & household services | Pest control services | exact |  |
| Pesticide Sales | Agriculture, farming & plantation | Agricultural input suppliers | close |  |
| Pet Shop | Retail, supermarkets & online commerce | - | close |  |
| Pharmaceuticals | Manufacturing, industrial production & factories | Pharmaceutical manufacturing | uncertain | Manufacturer (manufacturing) or distributor (pharmacy, wholesale)? |
| Pharmacy | Pharmacy, healthcare retail & medical supplies | Retail pharmacies (medicine shops) | exact |  |
| Photography Shop | Personal care, lifestyle & household services | Photography studios | close |  |
| Photography Studio | Personal care, lifestyle & household services | Photography studios | close |  |
| Pickle Manufacturing | Manufacturing, industrial production & factories | Food and beverage manufacturing | close |  |
| Pigeon Farming | Livestock, poultry, fisheries & aquaculture | Poultry farms | close |  |
| Plastic Factory | Manufacturing, industrial production & factories | Plastic manufacturing | exact |  |
| Plastic Waste Management | General business (Universal ERP) | - | fallback | Belongs to Natural resources & environmental businesses, which is hidden at sign-up (status future); kept in General until that industry is supported. |
| Poultry Farm | Livestock, poultry, fisheries & aquaculture | Poultry farms | exact |  |
| Print on Demand | Retail, supermarkets & online commerce | E-commerce businesses | uncertain | Online seller of printed goods; could be a printing business. |
| Printing Shop | Professional, business & creative services | - | uncertain | Cross-industry type "Printing press": manufacturing or professional services. |
| Quail Farming | Livestock, poultry, fisheries & aquaculture | Poultry farms | close |  |
| Real Estate Development | Real estate, property & facility management | Real estate developers | exact |  |
| Recycling Plant | General business (Universal ERP) | - | fallback | Belongs to Natural resources & environmental businesses, which is hidden at sign-up (status future); kept in General until that industry is supported. |
| Repair Shop | Electronics, technology & telecommunications retail | Electronics repair workshops | uncertain | Cross-industry type: electronics or automotive repair. |
| Resort | Hotel, accommodation, tourism & travel | Resorts | exact |  |
| Restaurant | Restaurant, food & beverage services | Restaurants | exact |  |
| Rice Mill | Food processing, agricultural processing & cold chain | Rice mills | exact |  |
| Rice Shop | Retail, supermarkets & online commerce | - | close |  |
| Ride Sharing | Transportation, logistics, fleet & mobility | Ride-sharing operators | exact |  |
| School | Education, training & research | Primary schools | close |  |
| Security Service | Professional, business & creative services | - | close |  |
| Seed Business | Agriculture, farming & plantation | Seed production | close |  |
| Sheep Farming | Livestock, poultry, fisheries & aquaculture | Goat and sheep farms | exact |  |
| Shrimp Farming | Livestock, poultry, fisheries & aquaculture | Shrimp farms | exact |  |
| Smart Home Systems | Electronics, technology & telecommunications retail | - | close |  |
| Snack/Chips Factory | Manufacturing, industrial production & factories | Food and beverage manufacturing | close |  |
| Software Company | Professional, business & creative services | Software development companies | exact |  |
| Solar Energy Business | General business (Universal ERP) | - | fallback | Belongs to Utilities & energy, which is hidden at sign-up (status future); kept in General until that industry is supported. |
| Spa | Personal care, lifestyle & household services | Spas and wellness centers | exact |  |
| Spice Grinding | Food processing, agricultural processing & cold chain | Spice processing | exact |  |
| Spice Shop | Retail, supermarkets & online commerce | - | close |  |
| Sports Goods Store | Retail, supermarkets & online commerce | - | close |  |
| Stationery Shop | Retail, supermarkets & online commerce | Bookshops and stationery shops | exact |  |
| Steel & Rod Factory | Manufacturing, industrial production & factories | Steel and metal fabrication | close |  |
| Street Food Shop | Restaurant, food & beverage services | Street food businesses | exact |  |
| Super Shop | Retail, supermarkets & online commerce | Supermarkets and hypermarkets | uncertain | A small super shop would get the supermarket extras (batch/expiry, dealer, HR): is that wanted, or Grocery shops? |
| Supermarket | Retail, supermarkets & online commerce | Supermarkets and hypermarkets | exact |  |
| Sweet Shop | Restaurant, food & beverage services | Sweet shops and confectioneries | exact |  |
| Tailoring | Personal care, lifestyle & household services | Tailoring shops | exact |  |
| Tailoring Shop | Personal care, lifestyle & household services | Tailoring shops | exact |  |
| Tea Shop | Restaurant, food & beverage services | Coffee shops and tea stalls | exact |  |
| Textile Mill | Manufacturing, industrial production & factories | Textile manufacturing | exact |  |
| Textile Store | Retail, supermarkets & online commerce | Clothing and fashion shops | close |  |
| Tour Guide Service | Hotel, accommodation, tourism & travel | Tour operators | close |  |
| Toys Store | Retail, supermarkets & online commerce | - | close |  |
| Travel Agency | Hotel, accommodation, tourism & travel | Travel agencies | exact |  |
| Tree Nursery | Agriculture, farming & plantation | Nursery businesses | exact |  |
| Truck Transport | Transportation, logistics, fleet & mobility | Trucking companies | exact |  |
| UI/UX Design | Professional, business & creative services | Graphic design studios | close |  |
| Vegetable Farming | Agriculture, farming & plantation | Vegetable farming | exact |  |
| Vegetable Shop | Retail, supermarkets & online commerce | - | close |  |
| Videography Agency | Events, entertainment, media & recreation | Photography and videography businesses | exact |  |
| Village Pharmacy | Pharmacy, healthcare retail & medical supplies | Retail pharmacies (medicine shops) | exact |  |
| Waste Management | General business (Universal ERP) | - | fallback | Belongs to Natural resources & environmental businesses, which is hidden at sign-up (status future); kept in General until that industry is supported. |
| Watch Shop | Retail, supermarkets & online commerce | - | uncertain | A luxury watch shop would be Jewellery and luxury goods (planned). |
| Water Bottling | Manufacturing, industrial production & factories | Food and beverage manufacturing | close |  |
| Water Purification | General business (Universal ERP) | - | fallback | Belongs to Natural resources & environmental businesses (water treatment), which is hidden at sign-up (status future); kept in General until that industry is supported. |
| Water Supply Systems | General business (Universal ERP) | - | fallback | Belongs to Utilities & energy / Natural resources, which is hidden at sign-up (status future); kept in General until that industry is supported. |
| Web Development | Professional, business & creative services | Software development companies | close |  |
| Wholesale Store | Wholesale, distribution & import/export | General wholesalers | exact |  |
| Wholesale Trader | Wholesale, distribution & import/export | General wholesalers | exact |  |
| YouTube Business | Professional, business & creative services | Content production agencies | close |  |
