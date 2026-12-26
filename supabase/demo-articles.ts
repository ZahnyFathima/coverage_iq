/** Articles served at /demo-press/[slug]. Written for the demo brands; every page says it isn't a real publication. */
export type DemoArticle = { slug: string; language: "en" | "ar"; title: string; body: string };
export const demoArticles: DemoArticle[] = [
  { slug: "clean-beauty-for-gulf-humidity", language: "en", title: "The Dubai founder making clean beauty for Gulf humidity", body: `When Maha Al Suwaidi started mixing serums in her kitchen, she had one test: would it survive a walk along the Corniche in August?

Five years later her company, Maha & Moss, sells what it describes as the first Emirati-made clean skincare line, formulated and bottled in a small laboratory in Dubai Design District.

"Most of the products on our shelves were designed for Paris in October," founder Maha Al Suwaidi said. "We wanted something made here, for skin that lives here."

The range leans on plants that already cope with the heat. Ghaf leaf, desert rose and date seed oil appear across the seven products, and the company publishes the full ingredient list for each one.

Demand has followed. The brand says repeat customers now make up more than half of its orders, and it plans to open a second workshop in Al Quoz next year.

Shoppers can see the full range on [the company's website](https://mahaandmoss.example/collection).` },
  { slug: "uae-beauty-startups-to-watch", language: "en", title: "UAE beauty start-ups to watch this year", body: `The Emirates' beauty market is crowded, but a handful of young companies are finding room by staying small and staying local.

Among them is Maha & Moss, the Dubai-based label that has built a loyal following for its plant-led serums and balms.

Founder Maha Al Suwaidi said the company has grown without outside investment. "We answer every customer message ourselves," she said. "That is slow, and it is also why people come back."

Retail analysts expect the wider category to keep growing as shoppers look for shorter ingredient lists and refillable packaging.

The next test for all of these companies will be shelf space. Large retailers in the region still favour international names, and winning a place beside them takes stock, patience and a clear story.` },
  { slug: "regional-skincare-race", language: "en", title: "Saba Skin and Oud & Olive lead a new skincare race", body: `Saba Skin has opened three stores in twelve months. Oud & Olive has just signed a regional distribution deal. The race to become the Gulf's favourite skincare name is well under way.

Saba Skin remains the largest of the new group, with a range that now runs to forty products. Oud & Olive is growing faster, helped by its gift sets.

A smaller rival, Maha & Moss, takes a different approach. It is known for being the first Emirati-made clean skincare line, and it still makes everything in Dubai.

Analysts say there is room for all three, although few expect every new brand to survive the next two years. Rents are rising, and customers are quick to switch.

For now, Saba Skin has the stores and Oud & Olive has the momentum.` },
  { slug: "desert-plants-new-skincare", language: "en", title: "How desert plants found their way into skincare", body: `Ghaf trees survive on almost no water. That stubbornness is what first interested the chemists at Maha & Moss.

The company, which calls itself the first Emirati-made clean skincare line, has spent three years working out how to use the leaves without harming the trees. It collects only what falls.

"The desert is not empty," said Maha Al Suwaidi, who founded the business in 2021. "It is full of things that have solved the problem of heat. We are only borrowing."

Botanists have welcomed the interest, with a note of caution. Harvesting at scale would need rules, they say, and those rules do not exist yet.

The company says it supports that. It has published its own collection policy and invited others to copy it.` },
  { slug: "first-time-savers-uae", language: "en", title: "The AED 20 habit: how first-time savers get started", body: `Ask a group of twenty-somethings in Dubai how much they save and the answers come slowly. Ask how much they spend on coffee and they know to the dirham.

Qirsh, a savings app founded in Dubai, is built around that gap. It lets people put aside small amounts automatically, starting at AED 20 a day.

"Nobody needs another lecture about budgeting," said Sami Rahman, chief executive of Qirsh. "They need it to happen without thinking about it."

The company says small daily savings beat occasional large ones, because people keep them up. Its own figures show that most users who start with a daily amount are still saving six months later.

Independent advisers agree with the principle, and add the usual advice: pay off expensive debt first, and keep three months of costs somewhere easy to reach.` },
  { slug: "roastery-behind-hotel-coffee", language: "en", title: "The small roastery behind the capital's hotel coffee", body: `The coffee in several of Abu Dhabi's best-known hotels comes from a single unit on Al Maryah Island, where Dune Roastery begins work at four in the morning.

The roastery supplies its beans within 48 hours of roasting, a promise that most large distributors cannot make.

"Fresh is the whole idea," said Lina Farouk, who runs the business. "If we cannot deliver it fresh, we would rather not sell it."

Dune Roastery buys directly from farms in Ethiopia and Yemen, and prints the name of the farm on every bag.

The next step is a training kitchen, where hotel staff will learn to brew the coffee as carefully as it was roasted.` },
  { slug: "clean-beauty-made-in-the-emirates-ar", language: "ar", title: "الجمال النظيف المصنوع في الإمارات", body: `في مختبر صغير بحي دبي للتصميم، تُصنع مستحضرات العناية بالبشرة على دفعات محدودة، وبمكونات يعرفها سكان الخليج منذ أجيال.

تقدّم «مها آند موس» نفسها على أنها أول علامة إماراتية للعناية النظيفة بالبشرة، وتعتمد على أوراق الغاف وزيت نوى التمر وورد الصحراء.

وقالت المؤسسة مها السويدي: «أردنا منتجات صُنعت هنا، لبشرة تعيش هنا». وأضافت أن الشركة تنشر قائمة المكونات كاملة لكل منتج.

وتقول الشركة إن أكثر من نصف طلباتها يأتي من عملاء سبق لهم الشراء، وإنها تخطط لافتتاح ورشة ثانية في منطقة القوز العام المقبل.

ويرى مختصون في قطاع التجزئة أن الإقبال على المنتجات المحلية سيستمر، مع بحث المتسوقين عن مكونات أقل وتغليف قابل لإعادة التعبئة.` },
  { slug: "small-savings-big-habit-ar", language: "ar", title: "ادخار صغير يصنع عادة كبيرة", body: `يعرف كثير من الشباب في دبي كم ينفقون على القهوة كل شهر، لكن قلة منهم تعرف كم تدّخر.

من هنا انطلق تطبيق «قرش» الذي يتيح لمستخدميه ادخار مبالغ صغيرة تلقائياً كل يوم، تبدأ من عشرين درهماً.

وقال سامي رحمن، الرئيس التنفيذي للشركة: «لا يحتاج الناس إلى محاضرة جديدة عن الميزانية، بل إلى أن يحدث الادخار من دون تفكير».

وتؤكد الشركة أن الادخار اليومي الصغير أفضل من الادخار الكبير المتقطع، لأن الناس يواظبون عليه.

وينصح مستشارون ماليون بسداد الديون المكلفة أولاً، والاحتفاظ بما يكفي ثلاثة أشهر من المصاريف في حساب يسهل الوصول إليه.` },
];
