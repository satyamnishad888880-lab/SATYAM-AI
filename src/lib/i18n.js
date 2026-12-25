const dictionaries = {
  en: {
    overview:"Overview",chat:"Chat",agents:"Agents",memory:"Memory",settings:"Settings",workspace:"WORKSPACE",system:"SYSTEM",
    dashboardLoaded:"Dashboard loaded",deviceActionsLocked:"Device actions locked",createdBy:"Created by",privateWorkspace:"PRIVATE WORKSPACE",
    conversation:"CONVERSATION",talkToSatyam:"Talk to SATYAM",ephemeral:"Ephemeral session · messages are not saved.",
    vibe:"VIBE",adaptive:"Adaptive · default",quick:"Quick & simple",detailed:"More detailed",technical:"Technical",focused:"Clear & focused",
    playful:"Playful banter",flirty:"Flirty banter · when invited",newChat:"New chat",useApiKey:"Use your API key",
    keyIntro:"Your key is saved in this browser's localStorage and sent only in the X-Satyam-Provider-Key request header. Clear key removes it. Skip it to use the server's default key.",
    providerKey:"PROVIDER API KEY",pasteKey:"Paste your API key",replaceKey:"A key is active · enter a new key to replace",
    keyStored:"Stored in browser localStorage · sent in request header only · never saved in chat/database",
    clearKey:"Clear key",saveKey:"Save key",hideKey:"Hide API key",revealKey:"Reveal API key",close:"Close",
    messagePlaceholder:"Message SATYAM or attach a photo…",messageLabel:"Message SATYAM",voice:"Voice",listening:"Listening…",photo:"Photo",
    removePhoto:"Remove photo",stop:"Stop",send:"Send message",thinking:"Thinking…",generationStopped:"Generation stopped. You can retry the prompt.",
    retryPrompt:"Retry prompt",speakLatest:"Speak latest",speechUnavailable:"Speech output is unavailable in this browser.",
    memoryTitle:"Memory center",personalContext:"PERSONAL CONTEXT",memoryLead:"Memory is user-controlled, reviewable and stored securely after integration.",
    memoryPending:"Memory integration pending",memoryDescription:"No long-term memories are being written from this frontend. Conversation context will be handled by the authenticated backend after its review.",
    consent:"Explicit consent before saving long-term personal details."
  },
  hi: {
    overview:"अवलोकन",chat:"चैट",agents:"एजेंट",memory:"मेमोरी",settings:"सेटिंग्स",workspace:"कार्यस्थल",system:"सिस्टम",
    dashboardLoaded:"डैशबोर्ड तैयार है",deviceActionsLocked:"डिवाइस एक्शन लॉक हैं",createdBy:"निर्माता",privateWorkspace:"निजी कार्यस्थल",
    conversation:"बातचीत",talkToSatyam:"SATYAM से बात करें",ephemeral:"अस्थायी सत्र · संदेश सेव नहीं होते।",
    vibe:"मूड",adaptive:"अपने आप · डिफ़ॉल्ट",quick:"छोटा और सरल",detailed:"विस्तृत",technical:"तकनीकी",focused:"स्पष्ट और केंद्रित",
    playful:"मज़ेदार बातचीत",flirty:"हल्की छेड़छाड़ · केवल आमंत्रण पर",newChat:"नई चैट",useApiKey:"अपनी API key इस्तेमाल करें",
    keyIntro:"आपकी key इस ब्राउज़र के localStorage में रहती है और केवल X-Satyam-Provider-Key request header में भेजी जाती है। हटाने पर key मिट जाती है। खाली छोड़ने पर सर्वर की key इस्तेमाल होगी।",
    providerKey:"प्रोवाइडर API KEY",pasteKey:"अपनी API key डालें",replaceKey:"एक key सक्रिय है · बदलने के लिए नई key डालें",
    keyStored:"ब्राउज़र localStorage में सेव · केवल request header में भेजी जाती है · चैट/डेटाबेस में सेव नहीं होती",
    clearKey:"Key हटाएँ",saveKey:"Key सेव करें",hideKey:"API key छिपाएँ",revealKey:"API key दिखाएँ",close:"बंद करें",
    messagePlaceholder:"SATYAM को संदेश लिखें या फोटो जोड़ें…",messageLabel:"SATYAM को संदेश",voice:"आवाज़",listening:"सुन रहा है…",photo:"फोटो",
    removePhoto:"फोटो हटाएँ",stop:"रोकें",send:"संदेश भेजें",thinking:"सोच रहा हूँ…",generationStopped:"जवाब रोक दिया गया। आप फिर कोशिश कर सकते हैं।",
    retryPrompt:"फिर कोशिश करें",speakLatest:"आख़िरी जवाब सुनें",speechUnavailable:"इस ब्राउज़र में आवाज़ उपलब्ध नहीं है।",
    memoryTitle:"मेमोरी केंद्र",personalContext:"निजी संदर्भ",memoryLead:"मेमोरी आपके नियंत्रण में है और समीक्षा योग्य होगी।",
    memoryPending:"मेमोरी इंटीग्रेशन अभी बाकी है",memoryDescription:"इस फ्रंटएंड से कोई लंबी अवधि की मेमोरी सेव नहीं होती। समीक्षा के बाद बातचीत का संदर्भ प्रमाणित बैकएंड संभालेगा।",
    consent:"लंबे समय की निजी जानकारी सेव करने से पहले स्पष्ट अनुमति ज़रूरी है।"
  },
  gu: {
    overview:"ઝાંખી",chat:"ચેટ",agents:"એજન્ટ્સ",memory:"મેમરી",settings:"સેટિંગ્સ",workspace:"કાર્યસ્થળ",system:"સિસ્ટમ",
    dashboardLoaded:"ડેશબોર્ડ તૈયાર છે",deviceActionsLocked:"ડિવાઇસ ક્રિયાઓ લૉક છે",createdBy:"નિર્માતા",privateWorkspace:"ખાનગી કાર્યસ્થળ",
    conversation:"વાતચીત",talkToSatyam:"SATYAM સાથે વાત કરો",ephemeral:"અસ્થાયી સત્ર · સંદેશા સાચવાતા નથી.",
    vibe:"મૂડ",adaptive:"અનુકૂળ · ડિફૉલ્ટ",quick:"ઝડપી અને સરળ",detailed:"વધુ વિગતવાર",technical:"ટેકનિકલ",focused:"સ્પષ્ટ અને કેન્દ્રિત",
    playful:"રમૂજી વાતચીત",flirty:"હળવી મજાક · આમંત્રણ હોય ત્યારે",newChat:"નવી ચેટ",useApiKey:"તમારી API key વાપરો",
    keyIntro:"તમારી key આ બ્રાઉઝરના localStorage માં રહે છે અને ફક્ત X-Satyam-Provider-Key request header માં મોકલાય છે. Clear કરવાથી key દૂર થાય છે.",
    providerKey:"પ્રોવાઇડર API KEY",pasteKey:"તમારી API key પેસ્ટ કરો",replaceKey:"એક key સક્રિય છે · બદલવા નવી key દાખલ કરો",
    keyStored:"બ્રાઉઝર localStorage માં સાચવેલ · ફક્ત request header માં મોકલાય છે · ચેટ/ડેટાબેઝમાં નહીં",
    clearKey:"Key દૂર કરો",saveKey:"Key સાચવો",hideKey:"API key છુપાવો",revealKey:"API key બતાવો",close:"બંધ કરો",
    messagePlaceholder:"SATYAM ને સંદેશ લખો અથવા ફોટો જોડો…",messageLabel:"SATYAM ને સંદેશ",voice:"અવાજ",listening:"સાંભળી રહ્યું છે…",photo:"ફોટો",
    removePhoto:"ફોટો દૂર કરો",stop:"રોકો",send:"સંદેશ મોકલો",thinking:"વિચારી રહ્યું છે…",generationStopped:"જવાબ અટકાવ્યો. ફરી પ્રયાસ કરી શકો છો.",
    retryPrompt:"ફરી પ્રયાસ કરો",speakLatest:"છેલ્લો જવાબ સાંભળો",speechUnavailable:"આ બ્રાઉઝરમાં અવાજ ઉપલબ્ધ નથી.",
    memoryTitle:"મેમરી કેન્દ્ર",personalContext:"વ્યક્તિગત સંદર્ભ",memoryLead:"મેમરી તમારા નિયંત્રણમાં અને સમીક્ષા કરી શકાય તેવી રહેશે.",
    memoryPending:"મેમરી ઇન્ટિગ્રેશન બાકી છે",memoryDescription:"આ ફ્રન્ટએન્ડ લાંબા ગાળાની મેમરી સાચવતું નથી. સમીક્ષા પછી પ્રમાણિત બેકએન્ડ વાતચીતનો સંદર્ભ સંભાળશે.",
    consent:"લાંબા ગાળાની વ્યક્તિગત માહિતી સાચવતા પહેલાં સ્પષ્ટ સંમતિ જરૂરી છે."
  },
  bn: {
    overview:"সংক্ষিপ্ত বিবরণ",chat:"চ্যাট",agents:"এজেন্ট",memory:"মেমরি",settings:"সেটিংস",workspace:"কর্মক্ষেত্র",system:"সিস্টেম",
    dashboardLoaded:"ড্যাশবোর্ড প্রস্তুত",deviceActionsLocked:"ডিভাইস অ্যাকশন লক করা",createdBy:"নির্মাতা",privateWorkspace:"ব্যক্তিগত কর্মক্ষেত্র",
    conversation:"কথোপকথন",talkToSatyam:"SATYAM-এর সঙ্গে কথা বলুন",ephemeral:"অস্থায়ী সেশন · বার্তা সংরক্ষিত হয় না।",
    vibe:"মুড",adaptive:"স্বয়ংক্রিয় · ডিফল্ট",quick:"সংক্ষিপ্ত ও সহজ",detailed:"আরও বিস্তারিত",technical:"প্রযুক্তিগত",focused:"স্পষ্ট ও মনোযোগী",
    playful:"মজার আলাপ",flirty:"হালকা ফ্লার্ট · আমন্ত্রণ থাকলে",newChat:"নতুন চ্যাট",useApiKey:"আপনার API key ব্যবহার করুন",
    keyIntro:"আপনার key এই ব্রাউজারের localStorage-এ থাকে এবং শুধু X-Satyam-Provider-Key request header-এ পাঠানো হয়। Clear করলে key মুছে যায়।",
    providerKey:"প্রোভাইডার API KEY",pasteKey:"আপনার API key পেস্ট করুন",replaceKey:"একটি key সক্রিয় · বদলাতে নতুন key দিন",
    keyStored:"ব্রাউজার localStorage-এ সংরক্ষিত · শুধু request header-এ পাঠানো হয় · চ্যাট/ডেটাবেসে নয়",
    clearKey:"Key মুছুন",saveKey:"Key সংরক্ষণ",hideKey:"API key লুকান",revealKey:"API key দেখান",close:"বন্ধ করুন",
    messagePlaceholder:"SATYAM-কে বার্তা লিখুন বা ছবি যোগ করুন…",messageLabel:"SATYAM-কে বার্তা",voice:"ভয়েস",listening:"শুনছে…",photo:"ছবি",
    removePhoto:"ছবি সরান",stop:"থামান",send:"বার্তা পাঠান",thinking:"ভাবছে…",generationStopped:"উত্তর থামানো হয়েছে। আবার চেষ্টা করতে পারেন।",
    retryPrompt:"আবার চেষ্টা করুন",speakLatest:"সর্বশেষ উত্তর শুনুন",speechUnavailable:"এই ব্রাউজারে স্পিচ উপলব্ধ নয়।",
    memoryTitle:"মেমরি কেন্দ্র",personalContext:"ব্যক্তিগত প্রসঙ্গ",memoryLead:"মেমরি আপনার নিয়ন্ত্রণে এবং পর্যালোচনাযোগ্য থাকবে।",
    memoryPending:"মেমরি ইন্টিগ্রেশন বাকি",memoryDescription:"এই ফ্রন্টএন্ডে দীর্ঘমেয়াদি স্মৃতি সংরক্ষণ করা হয় না। পর্যালোচনার পর প্রমাণীকৃত ব্যাকএন্ড কথোপকথনের প্রসঙ্গ সামলাবে।",
    consent:"দীর্ঘমেয়াদি ব্যক্তিগত তথ্য সংরক্ষণের আগে স্পষ্ট সম্মতি প্রয়োজন।"
  }
};
export function translate(language = "en", key) {
  const locale = dictionaries[language] ? language : "en";
  return dictionaries[locale][key] || dictionaries.en[key] || key;
}
