"""In which language is a text clearly written? A code like ``"de"``, or None.

    language_of("Wie lange dauert die Lieferung?")   # "de"
    language_of("ok"), language_of("iPhone 15 Pro")  # None

The answer is said to a model as a fact (`chat.answer_language`), so wrong is worse than None, and everything doubtful is None: one word,
a name, an address, code, words of two languages in one message. The detectors in `features/translator` and `humanize` answer English when
in doubt; they are for other work.

How: what the person only shows (quotes, code, addresses, a forwarded mail) is cut away. A script that one language has to itself needs a few
of its common words, so that a name in it proves nothing. Latin and Cyrillic are shared: there the common words are counted per language, a
word counts for every language that has it, and the best must be ahead of all others, `RIVALS` too: languages that are listed only so that
their texts are not taken for a neighbour's.
"""

from __future__ import annotations

import re
import unicodedata
from collections import Counter
from functools import lru_cache

#: A long paste says no more than its beginning.
ENOUGH = 2000

#: Words that carry a sentence: who, what, how, verbs, and what people ask a chat to do with a text. One of them is needed for an answer.
#: No greetings and no thanks: "hello", "merci" and "ciao" are written in every language.
STRONG = {
    "en": """i you he she we they my your our their his her me him them us it this that these those what which who where when why how is are was were be been do does did
        don' doesn' didn' isn' aren' can' won' it' i' what' that' let' there' we' you' they' dont doesnt didnt cant im whats lets thats am has have had will would should could can may must
        not much many need want like looking find show tell give get got know think buy sell send help work works book pay cost costs ship shipping make makes making made write
        prepare answer reply draft rewrite translate shorten shorter longer warmer friendlier simpler politer polite softer stronger clearer client customer letter text add remove change fix explain compare
        there here some any more less very too also still again only just now today tomorrow because if please about something anything someone everything cheaper come comes arrive arrives mean means say said take open paid order went else really maybe changed cancel into english money back first last next better best cheap cheapest closed available leave call wait problem wrong same different after before sentence paragraph word words end sounds sound rude correct recommend suggest included breakfast delete""",
    "de": """ich du wir ihr mich mir dich dir uns euch mein meine meinen meiner dein deine ihre ihren unser unsere was wer wo wie wann warum wieso welche welcher welches ist sind war waren bin bist sein habe hast hat haben hatte
        wird werden wurde würde kann kannst können könnt könnte möchte möchten muss müssen soll sollen darf nicht kein keine keinen viel viele mehr weniger sehr noch auch schon nur jetzt heute morgen hier dort gibt geht kostet kosten brauche
        suche suchen finde finden zeig zeige zeigen mach mache machen schreib schreibe schreiben bereite antworte antwort kürzer länger wärmer freundlicher höflicher einfacher kunden kunde brief bitte etwas wenn weil dass diese dieser dieses diesen
        lieferung bestellung wohnung erkläre übersetze ändere formuliere kürze entwurf weicher kommt kommen bedeutet heißt heisst erzähl sag sagen liegt lieber wohnungen bezahlen bestellen das übersetz ins englische englisch deutsche storniere stornieren meinem geld zurück erste zweite besser billiger günstigste günstiger offen geöffnet frei anrufen problem falsch andere anderen dann wohin dürfen unterlagen hund zurückgeben lösch lösche entferne letzten letzte satz absatz wort ende klingt korrigiere korrigier unhöflich empfehlen empfiehlst inklusive frühstück streiche ihm ihnen""",
    "fr": """je tu il elle nous vous ils elles me te mon ma mes ton ta tes votre vos notre nos ce cet cette ces ceci cela ça ca que quoi qui quel quelle quels quelles où comment quand pourquoi combien est sont était suis es êtes sommes ai as avez avons ont
        c' j' qu' n' cest jai peux peut pouvez pourriez voudrais veux veut voulez faut fait fais faire faites ne pas plus moins très trop aussi encore maintenant aujourd' demain ici coûte coute cherche chercher trouver montre montrez envoyer
        écris écrivez rédige rédigez prépare préparez prépares réponds répondez réponse court courte long longue bref chaleureux chaleureuse poli polie simple client lettre texte livraison appartement traduis explique rends rendez raccourcis ajoute quelque chose avoir être plutôt brouillon signifie dire raconte parle parlez arrive trouve payer appelle annule annulez commande anglais français argent rembourser premier deuxième mieux meilleur ouvert ouverts disponible appelez appeler problème autre après avant formel chien réduction documents enlève supprime retire dernière dernier phrase paragraphe mot fin sonne corrige lequel laquelle conseilles conseillez inclus petit déjeuner réécris lui leur""",
    "es": """yo tú él ella nosotros usted ustedes ellos mi mis tu tus su sus nuestro nuestra me te nos esto este esta estos estas eso ese esa qué que quién cuál cuáles dónde donde cómo como cuándo cuando porque cuánto cuanto cuánta cuántos cuesta cuestan
        es son era soy eres está esta están estoy ser estar hay he has ha han tengo tiene tienen tienes puedo puede puedes pueden podría quiero quiere quieres quisiera necesito necesita busco buscar busca hacer hace haz hazlo hazla no muy más mas menos
        también tambien todavía ahora hoy mañana aquí escribe escríbe escribir redacta prepara prepare preparar responde respuesta contesta corto corta largo cálido amable sencillo cliente carta texto envío envio entrega piso pero si algo traduce explica
        ponlo acórtalo añade quita cambia enséñame muéstrame dime borrador significa cuéntame llega queda pagar decir al traducir traducirlo inglés español cancela cancelar pedido descuento dinero devolver primero segundo mejor barato barata abierto abiertos disponible llamar problema otro otra después demasiado documentos perro para borra elimina última último frase párrafo palabra final suena corrige corrígelo recomiendas recomienda incluido desayuno reescribe fecha alta""",
    "it": """io tu lui lei noi voi loro mio mia miei tuo tua suo sua nostro nostra mi ti ci vi questo questa questi queste quello quella che chi cosa quale quali dove come quando perché perche quanto quanta quanti costa costano è sono era sei siamo essere
        ho hai ha abbiamo hanno posso può puoi possono potrebbe vorrei voglio vuole vuoi bisogno serve cerco cercare cerca fare fa fai fallo falla fammi non molto più piu meno anche ancora adesso ora oggi domani qui scrivi scrivere scrivimi
        prepara preparare preparami rispondi risposta breve lungo caldo caloroso cordiale gentile semplice cliente lettera testo spedizione consegna appartamento qualcosa traduci spiega rendilo rendila accorcia aggiungi togli cambia mostrami dimmi trovare avete c'è c' bozza significa raccontami arriva arrivano pagare trova dire servono annulla annullare ordine inglese italiano soldi rimborso primo secondo meglio migliore economico aperto aperti disponibile chiamare problema altro altra dopo prima troppo documenti cane sconto elimina cancella ultima ultimo frase paragrafo parola fine suona correggi correggilo consigli consiglia inclusa incluso colazione riscrivi alta gli""",
    "pt": """eu você voce vocês ele ela nós eles elas meu minha meus minhas seu sua nosso nossa me te isto isso este esta esse essa aquele que quem qual quais onde como quando porque quanto quanta quantos custa custam é são sao era sou está estão estou ser estar há
        tenho tem têm posso pode podem poderia quero quer queria gostaria preciso precisa procuro procurando procurar buscar fazer faz faça faca não nao muito mais menos também tambem ainda agora hoje amanhã amanha aqui escreva escreve escrever redija
        prepare prepara preparar responda responder resposta curto curta longo caloroso gentil simples cliente carta texto envio entrega apartamento algo traduza traduz explica explique deixe deixa encurte adicione tire mude mostre mostra diga encontrar rascunho significa conte fale chega fica pagar dizer cancele cancelar pedido inglês português dinheiro devolver primeiro segundo melhor barato aberto disponível ligar problema outro outra depois demais documentos cachorro desconto tira remova apague última último frase parágrafo palavra final soa corrija corrige recomenda incluído café manhã reescreva alta busca lhe""",
    "nl": """ik jij je u hij zij ze wij we jullie mijn jouw uw onze ons mij me dit dat deze die wat wie waar hoe wanneer waarom welke is zijn was waren ben bent heb hebt heeft hebben had kan kun kunt kunnen kon zou zal wil wilt willen moet moeten mag
        niet geen veel meer minder zeer erg nog ook al alleen nu vandaag morgen hier daar er kost kosten nodig zoek zoeken vinden vind laat maak maken schrijf schrijven bereid antwoord antwoorden korter langer warmer vriendelijker beleefder eenvoudiger
        klant brief tekst levering bezorging bestelling appartement iets als omdat vertaal leg wordt worden alsjeblieft graag naar voor concept opstellen komt komen betekent vertel ligt betalen bezorgd heet zeggen annuleer annuleren engels nederlands geld terug eerste tweede beter goedkoop goedkoopste open geopend beschikbaar bellen probleem andere daarna documenten hond korting zien haal verwijder weg laatste zin alinea woord einde klinkt verbeter aanraden inbegrepen ontbijt herschrijf hem haar""",
    "pl": """ja ty on ona my wy oni mój moja moje mojego twój twoja nasz nasza mnie mi ci cię nas was to ten ta te tego tej co kto gdzie jak kiedy dlaczego ile który która które jaki jaka jakie jest są sa był była było być jestem mam masz ma mamy mają
        mogę moge może można mozna możesz chcę chce chcesz chciałbym chciałabym potrzebuję szukam szukać znaleźć nie tak bardzo więcej wiecej mniej też także jeszcze teraz dziś dzisiaj jutro tutaj tu kosztuje kosztują zrób zrob napisz pisać
        przygotuj odpowiedz odpowiedź krócej krócej krótszy krótsza krótsze krótko dłużej cieplej cieplejszy milej uprzejmiej prościej klienta klient klientowi list tekst wysyłka dostawa mieszkanie mieszkania coś czy jeśli przetłumacz wyjaśnij skróć dodaj usuń zmień
        pokaż proszę szkic znaczy oznacza opowiedz przyjdzie znajduje zapłacić dworzec powiedz trochę anuluj anulować zamówienie zamówienia angielski polski pieniądze zwrot pierwszy drugi lepiej lepszy najtańsze tani tanie otwarte dostępne zadzwonić problem inny inna potem zbyt dokumenty potrzebne psa zniżka ostatnie ostatni zdanie akapit słowo koniec brzmi popraw polecasz polecacie wliczone śniadanie przepisz mu jej im""",
    "sv": """jag du han hon vi ni de dem mig dig oss er min mitt mina din ditt dina vår vårt våra detta denna dessa den det vad vem var hur när varför vilken vilket vilka är ar var vara blir har hade kan kunde skulle ska vill måste får finns
        inte ingen mycket många mer mindre också ocksa fortfarande nu idag imorgon här där kostar behöver letar söker hitta visa gör göra skriv skriva förbered svara svar kortare längre varmare vänligare artigare enklare kunden kund brev text frakt leverans
        lägenhet något om eftersom översätt förklara korta lägg ta ändra utkast snälla kommer betyder berätta ligger någonstans betala heter lite avboka avbeställ beställning engelska svenska pengar tillbaka första andra bättre billig billigare billigaste öppet ledig ringa problem annan annat sedan alltför dokument hund rabatt bort sista meningen stycket ordet slutet låter rätta rekommendera ingår frukost frukosten honom henne""",
    "da": """jeg du han hun vi i de dem mig dig os jer min mit mine din dit dine vores dette denne disse den det hvad hvem hvor hvordan hvornår når hvorfor hvilken hvilket hvilke er var være bliver har havde kan kunne ville skulle skal vil må får findes
        ikke ingen meget mange mere mindre også stadig nu dag morgen her der koster behøver brug leder søger finde vis gør gøre lav skriv skrive forbered svar svare kortere længere varmere venligere høfligere enklere kunden kunde brev tekst levering fragt
        lejlighed noget nogen hvis fordi oversæt forklar tilføj fjern ændr ændre udkast gerne kommer betyder fortæl ligger betale hedder lidt annuller annullere bestilling engelsk dansk penge tilbage første anden bedre billig billigere billigste åbent ledig ringe problem andet bagefter dokumenter hund rabat tage studerende med slet sidste sætning afsnit ordet slutningen lyder ret anbefale anbefaler inkluderet morgenmad morgenmaden omskriv andre ham hende""",
    "no": """jeg du han hun vi dere de dem meg deg oss min mitt mine din ditt dine vår vårt våre dette denne disse den det hva hvem hvor hvordan når hvorfor hvilken hvilket hvilke er var være blir har hadde kan kunne ville skulle skal vil må får finnes
        ikke ingen mye mange mer mindre også fortsatt nå dag morgen her der koster trenger leter søker finne vis gjør gjøre lag skriv skrive forbered svar svare kortere lengre varmere vennligere høfligere enklere kunden kunde brev tekst levering frakt
        leilighet noe noen ikkje eit dei eg kva korleis kvar hvis fordi oversett forklar fjern endre utkast gjerne kommer betyr fortell ligger betale heter litt avbestill kanseller bestilling ordren engelsk norsk penger tilbake første andre bedre billig billigere billigste åpent ledig ringe problem annet etterpå dokumenter hund hunden rabatt ta slett siste setningen setning avsnitt ordet slutten høres rett anbefale anbefaler inkludert frokost frokosten ham henne""",
    "tr": """ben sen o biz siz onlar benim senin bizim sizin bana sana bize size beni seni bu şu ne kim nerede nasıl ne kadar neden niçin hangi kaç var yok mı mi mu mü mıdır değil degil çok cok daha az en ama için icin istiyorum istiyoruz ister lazım gerek
        arıyorum ariyorum bul bulmak göster yap yapın yapar yaz yazın yazar hazırla hazırlayın cevap cevapla yanıt yanıtla kısa kısalt uzun sıcak samimi kibar nazik basit müşteriye müşteri mektup metin kargo teslimat daire şimdi bugün yarın burada bir şey eğer
        çünkü olabilir olur olsun misiniz mısınız musunuz ederim eder misin çevir açıkla ekle çıkar değiştir taslak lütfen ücreti fiyatı anlat anlatır demek geliyor gelir nedir söyle biraz ödeme iptal et etmek siparişimi siparişi sipariş ingilizceye ingilizce türkçe para iade ilk ikinci ucuz ucuzunu açık müsait aramak sorun başka sonra fazla belge belgeler gerekli köpeğimi getirebilir miyim miyiz indirim alabilir sil son cümleyi cümle paragraf kelime sonuna düzelt önerirsin önerirsiniz hangisini hangisi dahil kahvaltı yeniden ona onlara""",
    "ro": """eu tu el ea noi voi ei ele meu mea tău ta sau nostru mă ma îmi imi îți vă va ne acest această aceasta acesta asta ce cine care unde cum când cand de ce cât cat câți costă costa este e sunt era sunteți ești fi am ai are avem aveți au
        pot poate poți puteți vreau vrea doresc aș as trebuie caut căuta găsi nu foarte mai mult puțin putin și si încă acum azi mâine maine aici scrie scrieți pregătește pregateste răspunde raspunde răspuns raspuns scurt scurtă scurteaza lung cald călduros
        politicos simplu client clientului clientul scrisoare text livrare livrarea apartament ceva dacă daca pentru fă fa traduce explică adaugă șterge schimbă arată ciornă înseamnă spune ajunge vine află găsesc plăti anulează anula comanda comandă engleză română bani înapoi primul doilea bine ieftin ieftină deschis disponibil suna problemă altul alta după prea documente câine reducere există sterge ultima ultimul propoziție frază cuvânt sfârșit sună corectează recomanzi recomandați inclus micul dejun rescrie mi ți parola îi lui""",
    "cs": """já ty on ona my vy oni můj moje mého tvůj náš naše váš vaše mně mi mě ti tě nás vás to ten ta tento tato toto co kdo kde jak kdy proč kolik který která které jaký jaká jaké je jsou byl byla bylo být jsem jste jsme mám máte má máme mají
        můžu mohu může můžete lze chci chce chcete chtěl chtěla bych potřebuji potřebuju hledám hledat najít ne není neni ano velmi více vice méně také taky ještě teď nyní dnes zítra tady zde stojí stoji udělej udelej napiš napis napište
        připrav priprav připravte odpověz odpověď odpoved kratší kratsi kratší kratčeji delší vřelejší srdečnější zdvořilejší jednodušší zákazníkovi zákazník klientovi dopis text doprava doručení byt něco neco pokud jestli protože přelož vysvětli zkrať přidej
        odstraň změň ukaž koncept prosím znamená řekni přijde nachází najdu zaplatit trochu zruš zrušit objednávku objednávka moji angličtiny česky peníze zpět první druhý lepší lépe levný levnější nejlevnější otevřeno volný zavolat problém jiný jiná potom příliš moc dokumenty psa sleva smaž smazat poslední větu věta odstavec slovo konec zní oprav doporučuješ doporučujete zahrnuta snídaně přepiš ceně mu jí jim""",
    "vi": """tôi toi bạn chúng mình anh chị em của cua này nay đó gì gi ai đâu dau nào nao khi sao bao nhiêu nhieu là la có co không khong được duoc phải muốn muon cần can tìm tim thể rất rat hơn hon nữa cũng vẫn bây giờ hôm mai đây giá
        làm lam viết viet soạn soan chuẩn bị trả lời tra loi câu ngắn ngan dài ấm áp thân thiện lịch sự đơn giản khách hàng khach hang thư văn bản giao vận chuyển căn hộ cho với và một hãy giúp giup dịch giải thích thêm bớt sửa nháp nghĩa kể nói đến chút hủy tiếng việt tiền lại đầu tốt rẻ nhất mở cửa còn gọi vấn đề khác sau quá giấy tờ chó giảm bỏ xóa cuối đoạn từ nghe khuyên chọn cái gồm bữa sáng""",
    "ru": """я ты он она мы вы они мой моя моё мои мне меня тебе тебя вам вас нам нас его её ее их наш наша ваш ваша этот эта это эти что кто где как когда почему зачем сколько какой какая какие какое который есть был была было быть буду будет
        могу может можно можете нужно нужен нужна надо хочу хочет хотим хотел хотела ищу ищем найти найди найдите покажи покажите не нет очень больше меньше ещё еще тоже также уже только сейчас сегодня завтра здесь стоит стоят сделай сделайте напиши напишите
        подготовь подготовьте ответь ответьте ответ короче покороче длиннее теплее потеплее мягче вежливее проще дружелюбнее клиенту клиента клиент письмо письма текст доставка доставки квартиру квартира если чтобы потому или переведи объясни сократи добавь убери
        измени черновик пожалуйста дешевле дела работает расскажи расскажите про значит означает скажи придет придёт находится приедет оплатить немного чуть отмени отмените заказ заказа слишком переделай переделайте английский русский языке деньги вернуть верните первый второй лучше дешевый самый работаете открыто свободно позвоните проблема другой другая такой такая после документы нужны последнее последний предложение абзац слово слова конец конце звучит исправь исправьте грубо посоветуй посоветуете завтрак включен включён удали перепиши ему ей им""",
    "uk": """я ти він вона ми ви вони мій моя моє мої мені мене тобі тебе вам вас нам нас його її їх наш наша ваш ваша цей ця це ці що хто де як коли чому навіщо скільки який яка які яке є був була було бути буду буде можу може можна можете потрібно
        потрібен потрібна треба хочу хоче хочемо шукаю шукаємо знайти знайди покажи покажіть не ні немає дуже більше менше ще також теж вже тільки зараз сьогодні завтра тут коштує коштують зроби зробіть напиши напишіть підготуй підготуйте відповідь відповідай
        коротше довше тепліше ввічливіше простіше дружніше клієнту клієнта клієнт лист листа текст доставка доставки квартиру квартира якщо щоб тому або переклади поясни скороти додай прибери зміни чернетку чернетка справи працює розкажи розкажіть про означає скажи прийде знаходиться приїде оплатити трохи переклад англійською українською скасуй скасуйте замовлення гроші повернути перший другий краще дешевше дешевий відкрито вільно зателефонуйте проблема інший інша після занадто документи потрібні знижка собакою видали останнє останній речення абзац слово кінець кінці звучить виправ грубо порадите порадиш включений сніданок перепиши йому їй їм""",
    "bg": """аз ти той тя ние вие те мой моя моята моето мен ми те теб ви ни нас вас нашия вашия този тази това тези какво кой коя къде как кога защо колко който която които е съм си сте сме са беше бъде ще мога може можете можеш трябва искам иска искаме
        търся търсим намеря намери покажи не няма има много повече по-малко още също вече само сега днес утре тук струва струват направи направете го напиши напишете подготви подгответе отговор отговори кратко по-кратко по-кратък по-топло по-топъл по-учтиво
        по-просто клиента клиент клиентът писмо писмото текст текста доставката доставка апартамент ако защото или преведи обясни съкрати добави махни промени чернова моля разкажи означава кажи пристига намира идва платя малко откажи поръчката поръчка английски български пари връщане първия втория добре по-добре евтин най-евтиното най-евтино отворено свободно проблем друг друга след твърде прекалено документи нужни куче отстъпка какви какъв изтрий последното последния изречение изречението абзац дума края звучи поправи препоръчали препоръчвате включена включено закуска закуската препиши бихте му им""",
}

#: Words that also stand in titles, names and addresses: "The Lord of the Rings", "Calle de la Paz". They count, but prove nothing alone.
WEAK = {
    "en": "the a an of in on at to for from with and or but by as no yes than then into over out up so all one two new good price rent apartment delivery order",
    "de": "der die das den dem des ein eine einen einem einer und oder aber von vom zu zum zur im in am an auf aus bei mit nach für fur über unter ohne bis als so ja nein preis",
    "fr": "le la les l' d' un une des du de au aux et ou mais à a dans sur sous avec sans pour par en y si oui non ci prix",
    "es": "el la los las un una unos unas de del al a en y o con sin por para sobre entre sí precio",
    "it": "il lo la i gli le l' un uno una un' del dello della dei degli delle dell' di a al alla ai alle all' da dal dalla dall' in nel nella nell' su sul sulla con per tra fra e ed o ma se si sì no prezzo",
    "pt": "o a os as um uma uns umas de do da dos das em no na nos nas ao à e ou mas com sem por para pelo pela se sim preço",
    "nl": "de het een en of maar van in op aan te ten om met zonder bij uit door over tot voor naar ja nee prijs",
    "pl": "i a w we z ze na do od o u po za przez dla przy pod nad oraz albo lub ale cena",
    "sv": "en ett och eller men av i på från till med utan för vid under över efter som att ja nej pris",
    "da": "en et og eller men af i på fra til med uden for ved under over efter som at ja nej pris",
    "no": "en et ei og eller men av i på fra til med uten for ved under over etter som at å ja nei pris",
    "tr": "ve veya ile de da ki gibi kadar sonra önce evet hayır fiyat",
    "ro": "un o unei unui la din în in pe cu fără sau dar pentru prin al ale ai lui da preț",
    "cs": "a i v ve z ze na do od o u po za pro při pod nad s se si k ke nebo ale cena",
    "vi": "các những trong trên dưới ở từ đến về thì mà hay hoặc nhưng",
    "ru": "и а в во на с со к ко о об от до из у за для по под над при без через но да же ли бы ни одно один одна цена",
    "uk": "і й та а в у на з із зі до від о об за для по під над при без через але так же чи б би ні один одна одне ціна",
    "bg": "и а в във на с със към о от до из за по под над при без през но да ли цена",
}

#: Neighbours that are never the answer. A text in one of them must not pass for the language beside it.
RIVALS = {
    "sk": "ja ty my vy čo kto kde ako kedy prečo koľko ktorý ktorá je sú bol bola byť som ste sme mám máte môžem môže chcem chce potrebujem hľadám nie je veľmi viac menej tiež ešte teraz dnes stojí urob napíš priprav odpoveď kratšie pre a alebo ale na do od za sa si s v z že tento táto toto musí byť hodnota bolo pri",
    "ca": "jo nosaltres vosaltres què qui on com quan perquè quant quina quin és són era sóc està tinc té pot puc vull vol necessito busco no molt més menys també encara ara avui aquí amb i o però per a el la els les un una de del dels al als en aquest aquesta això ha heu fes escriu prepara resposta curt valor camp ser",
    "gl": "eu ti nós vostede o a os as un unha unhas xa ten polo pola minuto máis é son foi está teño ten pode podo quero non moi máis tamén agora hoxe aquí para con sen por no na nos nas do da dos das ao que onde cando canto como este esta isto ou e debe ser",
    "hr": "ja ti mi vi oni što šta tko ko gdje gde kako kada zašto koliko koji koja koje je su bio bila biti sam ste smo imam imate mogu može možete želim želi trebam treba tražim ne nije nema vrlo više manje također još sada danas ovdje košta napiši pripremi odgovor kraće i ili ali za na u od do iz s sa po ovaj ova ovo to mora da se",
    "sl": "jaz ti mi vi kaj kdo kje kako kdaj zakaj koliko kateri katera je so bil bila biti sem ste smo imam imate lahko želim iščem ne ni zelo več manj tudi še zdaj danes tukaj in ali za na v od do iz z s po ta to mora se pri",
    "id": "saya aku kamu anda dia kami kita mereka ini itu apa siapa di mana ke dari yang bagaimana kapan mengapa kenapa berapa ada adalah tidak bukan bisa dapat harus mau ingin perlu cari sangat lebih juga masih sekarang hari dan atau tapi untuk dengan pada buat tulis siapkan jawaban pendek nilai",
    "fi": "minä sinä hän me te he mikä mitä kuka missä miten milloin miksi kuinka paljon on ovat oli olla olen ei en voi voin haluan tarvitsen etsin tämä se ja tai mutta että kun jos hyvin enemmän myös vielä nyt tänään täällä arvo",
    "hu": "én te ő mi ti ők mit ki hol hogyan mikor miért mennyi melyik van vannak volt lenni vagyok nem igen lehet kell szeretnék akarok keresek ez az a egy és vagy de hogy ha nagyon több is még most ma itt meg írj készíts válasz rövidebb érték",
    "af": "ek jy hy sy ons julle hulle my jou dit hierdie wat wie waar hoe wanneer hoekom is was kan sal wil moet nie geen baie meer ook nog nou vandag hier die en of maar van in op vir met n te om nodig aan as by sonder dié te",
    "et": "mina sina tema meie teie nad mis kes kus kuidas millal miks palju on oli olla olen ei saab saan tahan vajan otsin see ja või aga et kui väga rohkem ka veel nüüd täna siin peab",
    "lt": "aš tu jis ji mes jūs jie kas kur kaip kada kodėl kiek yra buvo būti esu ne nėra gali galiu noriu reikia ieškau šis ši tai ir ar bet kad jei labai daugiau taip dar dabar šiandien čia su į iš turi",
    "eo": "mi vi li ŝi ni ili kio kiu kie kiel kiam kial kiom estas estis esti ne povas volas bezonas la kaj aŭ sed por kun de al en ĉi tiu tio devas",
    "sq": "unë ti ai ajo ne ju ata çfarë kush ku si kur pse sa është janë ishte jam ka kanë mund dua duhet një dhe ose por për me në nga të e i ky kjo shumë më nuk",
    "tl": "ako ikaw ka siya kami tayo kayo sila ko mo niya ano sino saan paano kailan bakit magkano ang ng sa mga ay at o pero para na hindi may meron gusto ito iyon",
    "az": "mən sən o biz siz onlar bu nə kim harada necə niyə hansı neçə var yox deyil çox daha az amma üçün istəyirəm lazımdır və ya ilə bir",
    "sr": "ја ти он она ми ви они што шта ко где како када зашто колико који која које је су био била бити сам сте смо имам имате могу може желим треба тражим не није нема врло више мање још сада данас овде кошта и или али за на у од до из са по овај ова ово то мора да се",
    "mk": "јас ти тој таа ние вие тие што кој каде како кога зошто колку кој која кои е се беше биде сум сте сме имам имате може можам сакам треба барам не нема многу повеќе помалку уште сега денес тука чини и или но за на во од до со по овој оваа ова мора да ќе го ја или само вашата празна",
    "be": "я ты ён яна мы вы яны мой мая мне мяне што хто дзе як калі чаму колькі які якая ёсць быў была быць магу можа трэба хачу шукаю не няма вельмі больш менш яшчэ таксама зараз сёння тут каштуе зрабі напішы адказ карацей і або але на з да ад у для па гэта гэты гэтая пасля ці яго",
    "kk": "мен сен ол біз сіз олар бұл не кім қайда қалай қашан неге қанша бар жоқ емес өте және немесе бірақ үшін керек болуы тиіс",
    "ky": "мен сен ал биз сиз алар бул эмне ким кайда кандай качан канча бар жок эмес абдан жана же бирок үчүн керек болушу",
    "mn": "би чи бид та тэд энэ юу хэн хаана яаж хэзээ яагаад хэд байна байгаа биш үгүй маш болон эсвэл гэхдээ ёстой нь",
    "tg": "ман ту ӯ мо шумо онҳо ин чӣ кӣ куҷо чӣ хел кай чаро чанд аст нест бояд ва ё барои бо аз дар ба",
}

#: Letters (and signs) by which a word that is in no list is still known.
_TELLING = {
    "de": r"ß", "es": r"ñ|ción$", "fr": r"œ", "pt": r"ção$|ções$|ões$|ão$", "pl": r"[łżźśń]", "cs": r"[řěů]", "ro": r"[șțţ]", "tr": r"ğ|(?<=[^\W\d_])ı|ı$",
    "vi": r"[ơư\u1ea0-\u1ef9]", "uk": r"[їєґ]", "ru": r"[ыэё]",
}
_TELLING = {language: re.compile(pattern) for language, pattern in _TELLING.items()}

#: The letters beyond a-z or а-я that a language writes. A small word with another one speaks against it.
_LETTERS = {
    "en": "éïèñçê", "de": "äöüßé", "fr": "àâæçéèêëîïôœùûüÿ", "es": "áéíñóúü", "it": "àèéìíîòóù", "pt": "áàâãçéêíóôõúü", "nl": "éèëïíóöüáê", "pl": "ąćęłńóśźż", "sv": "åäöé", "da": "æøåéó", "no": "æøåéòôó",
    "tr": "çğıöşüâîû", "ro": "ăâîșşțţ", "cs": "áčďéěíňóřšťúůýž", "vi": "àáâãèéêìíòóôõùúýăđĩũơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ",
    "ru": "ёыэъ", "uk": "іїєґ", "bg": "ъѝ",
}
_LATIN_CODES = frozenset(code for code in STRONG if code not in ("ru", "uk", "bg"))
_ELSEWHERE_CYRILLIC = frozenset("ыэёъ")  # inside а-я, and not in every Cyrillic alphabet

_SHOWN = re.compile(
    r"```.*?(?:```|\Z)|`[^`\n]*`|<[^<>\n]{1,200}>|\b(?-i:SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER)\b.*"  # code and tags
    r"|«[^»]*»|“[^”]*”|„[^“”\"]*[“”\"]|\"[^\"]*\"|『[^』]*』|「[^」]*」|《[^》]*》|(?<!\w)['‘][^'’\n]*\s[^'’\n]*['’](?!\w)"  # quotations
    r"|^[ \t]*>.*$"  # a quoted line of a mail
    r"|\S*(?:https?:|www\.|@)\S*|\b[\w-]+(?:\.[\w-]+)*\.[a-z]{2,6}(?:/\S*)?(?!\w)|\S*[_/\\{}=<>$#]\S*",  # addresses, paths, names of code
    re.DOTALL | re.MULTILINE | re.IGNORECASE,
)
#: Where a forwarded mail begins: what follows is somebody else's.
_FORWARDED = re.compile(r"^[ \t]*(?:-{3,}|_{5,}|(?:from|von|de|da|od|от|від|fra|från|van|subject|betreff|objet|oggetto|asunto|тема)[ \t]*:).*", re.IGNORECASE | re.MULTILINE | re.DOTALL)
_PART = re.compile(r"[^.!?:;\n…。！？：]+[.!?:;\n…。！？：]*")
_WORD = re.compile(r"по-[а-я]+|[^\W\d_]+'?")
_BEGINNING = re.compile(r"\A([^\n:：]*[:：])")
_ENGLISH_ENDING = re.compile(r"(?<=[a-z])'(?:s|t|m|d|ll|re|ve)\b", re.IGNORECASE)


def _plain(word: str) -> str:
    """Without accents, as people type in a hurry. Very short words stay: "à" is not "a"."""
    if len(word) < 3 or not word[0].isascii() and "\u0400" <= word[0] <= "\u052f":
        return word
    return "".join(c for c in unicodedata.normalize("NFD", word.replace("ł", "l").replace("đ", "d").replace("ı", "i")) if not unicodedata.combining(c))


@lru_cache(maxsize=1)
def _lexicon() -> tuple[dict[str, frozenset[str]], frozenset[tuple[str, str]]]:
    """`{word: languages}` with the unaccented spellings, and the strong `(word, language)` pairs."""
    known: dict[str, set[str]] = {}
    strong: set[tuple[str, str]] = set()
    for table in (STRONG, WEAK, RIVALS):
        for language, words in table.items():
            for word in words.split():
                for spelling in {word, _plain(word)}:
                    known.setdefault(spelling, set()).add(language)
                    if table is not WEAK:
                        strong.add((spelling, language))
    return {word: frozenset(languages) for word, languages in known.items()}, frozenset(strong)


def _languages_of(word: str) -> frozenset[str]:
    known, _ = _lexicon()
    if found := known.get(word):
        return found
    return frozenset(language for language, telling in _TELLING.items() if telling.search(word))


def _is_title(part: str, words: list[str]) -> bool:
    """"Life is Beautiful": every longer word begins with a capital. A question is none, nor is a text all in capitals."""
    long = [word for word in words if len(word) > 3]
    return len([w for w in words if w[0].isupper()]) > 1 and all(w[0].isupper() for w in long) and "?" not in part and not part.isupper()


def _foreign(word: str, language: str) -> bool:
    """A small word with a letter that `language` does not have. (A capital: a name, "München".)"""
    if word[0].isupper():
        return False
    extra = _LETTERS[language]
    if language in _LATIN_CODES:
        return any(not c.isascii() and c not in extra for c in word if c != "'")
    return any(c not in extra and (c in _ELSEWHERE_CYRILLIC or not "а" <= c <= "я") for c in word if c != "-")


def _by_words(parts: list[tuple[str, list[str]]]) -> str | None:
    """The language of Latin or Cyrillic words, sentence by sentence and together."""
    _, strong = _lexicon()
    seen = {word.lower(): word for _, words in parts for word in words}
    hits, weight = Counter(), Counter()
    firm: dict[str, set[str]] = {}
    for word in seen:
        languages = _languages_of(word)
        for language in languages:
            hits[language] += 1
            weight[language] += 1 / len(languages)
            if (word, language) in strong:
                firm.setdefault(language, set()).add(word)
    if not hits:
        return None
    best = max(hits, key=lambda language: (hits[language], weight[language]))
    if best in RIVALS or best not in firm or hits[best] < 2 or weight[best] < 0.8 or hits[best] / len(seen) < 0.3:
        return None
    if any(count > 0.85 * hits[best] for language, count in hits.items() if language != best):
        return None  # Danish and Norwegian share most words: one word of difference is enough only in a short text
    if any(len({word for word in words if best not in _languages_of(word)}) > 1 for language, words in firm.items() if language != best):
        return None  # two words that only another language has: the message holds both, and nobody knows which is the person's
    if 6 * sum(_foreign(word, best) for word in seen.values()) > hits[best]:
        return None
    return best if all(_agrees(part, words, best) for part, words in parts) else None


def _agrees(part: str, words: list[str], language: str) -> bool:
    """Does one sentence speak against the language of the whole? "Answer this: Guten Tag, wir möchten ..." is not German."""
    found = [_languages_of(word.lower()) for word in words]
    if any(language in languages for languages in found):
        return True
    return not part.rstrip().endswith((":", "：")) and not any(len(languages) == 1 for languages in found)


_NO_TONOS = str.maketrans("άέήίόύώϊϋΐΰ", "αεηιουωιυιυ")  # Greek typed in a hurry has no accents

# Scripts of one language, or of few. Letters, then words of which one must be there.
_SCRIPTS = {
    "el": (re.compile(r"[\u0370-\u03ff\u1f00-\u1fff]+"), frozenset((
        "και να το του την της τον τα τι πως πού που ποιο ποια πόσο πόσα πότε γιατί είναι είμαι έχω έχει έχετε έχεις θέλω θέλει θα δεν μην μου μας σας για με σε από αυτό αυτή πιο κάνε κάντε γράψε γράψτε ετοίμασε ετοιμάστε απάντησε απάντηση ψάχνω μπορώ μπορείτε μπορείς "
        "σύντομο ζεστό πελάτη μετάφρασε κοστίζει χρειάζομαι βρες δείξε κοντά στη στο στην στον").translate(_NO_TONOS).split())),
    "he": (re.compile(r"[\u0590-\u05ff]+"), frozenset(
        "של את זה זאת מה מי איך כמה איפה מתי למה אני אתה אנחנו לי לך לא יש אין עם על רוצה צריך צריכה מחפש מחפשת אפשר יכול האם גם יותר תכין תכיני הכן תכתוב תכתבי כתוב תשובה תענה קצר חם ללקוח תרגם עולה תעשה מחק תמחק כלול כלולה".split())),
    "ar": (re.compile(r"[\u0600-\u06ff]+"), frozenset(
        "هل كم أين اين أريد اريد كيف متى هذا هذه احذف لماذا ماذا في على إلى الى عن ليس يوجد عندي لدي يمكن يمكنني أحتاج أبحث ابحث اكتب أكتب اجعله اجعلها حضر جهز رد ردا أكثر اكثر أقصر اقصر للعميل ترجم أنا نحن أرني ارني إلغاء من فضلك".split())),
}
_NOT_ARABIC = re.compile(r"[پچژگکیٹڈڑںےہھەۆێ]")  # Persian, Urdu, Kurdish
_THAI = re.compile(r"[\u0e00-\u0e7f]")
_THAI_WORDS = re.compile(r"ครับ|ค่ะ|ไหม|มั้ย|อะไร|เท่าไหร่|เท่าไร|ที่ไหน|เมื่อไหร่|เมื่อไร|อย่างไร|ยังไง|ทำไม|ฉัน|อยาก|ต้องการ|ช่วย|เขียน|เตรียม|ตอบ|ให้|หน่อย|กว่านี้|ขอดู|ที่สุด|สั้นลง|ลูกค้า|แปล|ไม่|ได้|กำลัง")
_HANGUL = re.compile(r"[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3]+")
#: Endings of verbs and particles, and question words. A name or an address has none.
_KOREAN = re.compile(r"(?:요|니다|니까|까|줘|줄래|게|해|는|를|을|에서|으로|면|데|네)$|^(?:언제|얼마|어디|무엇|뭐|왜|어떻게|추천|좀|답장|답변|이거|저는)")
_KANA = re.compile(r"[\u3040-\u309f\u30a0-\u30ff]")
_HIRAGANA = re.compile(r"[\u3040-\u309f]")
_JAPANESE = re.compile(r"です|ます|ください|下さい|たい|ない|して|った|いて|えて|んで|どこ|いつ|いくら|なぜ|どう|もっと|ですか|[はをがにで]|く$")
_HAN = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]")
#: Characters and words of Chinese that a Japanese text without kana does not hold: "東京大学" and "返信準備" say nothing.
_CHINESE = re.compile(r"[吗嗎你您请請这這们們么麼什帮幫给没沒怎呢吧哪钱錢还還我想]|一下|一点|一點|一些|回复|回覆|更短|更简|更热|怎么|能不能|可以|删|刪|客户|客戶|翻译|翻譯")
_LATIN = re.compile(r"[a-z\u00c0-\u024f\u1e00-\u1eff]", re.IGNORECASE)
_CYRILLIC = re.compile(r"[\u0400-\u052f]")


def _by_script(said: str) -> str | None:
    """The language of a script other than Latin and Cyrillic."""
    if _HIRAGANA.search(said):
        return "ja" if len(_HIRAGANA.findall(said)) > 1 and _JAPANESE.search(said.strip(" \n.!?。！？")) else None
    if hangul := _HANGUL.findall(said):
        return "ko" if sum(map(len, hangul)) > 2 and any(_KOREAN.search(word) for word in hangul) else None
    if _HAN.search(said):
        return "zh" if len(_HAN.findall(said)) > 2 and not _KANA.search(said) and _CHINESE.search(said) else None
    if _THAI.search(said):
        return "th" if _THAI_WORDS.search(said) else None
    for language, (letters, common) in _SCRIPTS.items():
        words = letters.findall(said)
        if len(words) > 1 and any(word.lower().translate(_NO_TONOS) in common for word in words):
            return None if language == "ar" and _NOT_ARABIC.search(said) else language
    return None


_SAME = str.maketrans({"’": "'", "ʼ": "'", "İ": "i"})


def _without_shown(text: str) -> str:
    """The person's own words: no quotation, code, address or forwarded mail."""
    text = unicodedata.normalize("NFC", text[:ENOUGH]).translate(_SAME)
    return _FORWARDED.sub(" ", _SHOWN.sub(" ", text))


def language_of(text: str) -> str | None:
    """The language `text` is clearly written in (ISO 639-1), or None."""
    said = _without_shown(text)
    return _judge(said) or _before_a_paste(said)


def _before_a_paste(said: str) -> str | None:
    """"Prepare a reply:" and then a long letter in another language: the short beginning is the person's."""
    own, _, pasted = (_BEGINNING.sub(r"\1\n", said.strip(), count=1)).partition("\n")
    if 3 * len(own) > len(pasted.strip()) or _judge(pasted) is None:
        return None
    return _judge(own.rstrip(" :："))


def _judge(said: str) -> str | None:
    counted = Counter({
        "latin": len(_LATIN.findall(said)), "cyrillic": len(_CYRILLIC.findall(said)),
        "other": sum(1 for c in said if c.isalpha() and not _LATIN.match(c) and not _CYRILLIC.match(c)),
    })
    if not counted.total():
        return None
    parts = _PART.findall(_ENGLISH_ENDING.sub("' ", said))
    by_words = {}
    for script, letters in (("latin", _LATIN), ("cyrillic", _CYRILLIC)):
        words = [(part, [word for word in _WORD.findall(part) if letters.match(word)]) for part in parts]
        by_words[script] = [(part, found) for part, found in words if found]
    if counted["latin"] > 2 * (counted["cyrillic"] + counted["other"]):
        if any(not _LATIN.search(part) and any(c.isalpha() for c in part) for part in parts):
            return None  # a whole sentence in another script stands beside it
        return _unless_title(by_words["latin"])
    if _by_words(by_words["latin"]):
        return None  # "Переведи: we would like to ..." holds two languages
    if counted["cyrillic"] > 2 * counted["other"]:
        return _unless_title(by_words["cyrillic"])
    return _by_script(said) if counted["other"] > 2 * counted["cyrillic"] else None


def _unless_title(parts: list[tuple[str, list[str]]]) -> str | None:
    return _by_words([(part, words) for part, words in parts if not _is_title(part, words)])


__all__ = ["language_of"]
