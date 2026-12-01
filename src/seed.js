// Starter content. Everything marked sample is fictional and is labelled as such in the UI.
import { uid } from './store.js';

const hoursAgo = (h) => Date.now() - h * 3_600_000;

const PETS = [
  ['Biscuit Baron', 'Dog', 'Indie', '3 yrs', '🐕', 'mango', 'Certified sofa inspector. Will trade secrets for cheese.', 'Plotting snacks', [92, 99, 60, 74]],
  ['Mochi Moonbeam', 'Cat', 'Persian', '2 yrs', '🐈', 'cotton', 'I knock things off tables for science.', 'Judging you', [40, 70, 98, 95]],
  ['Sir Waffles', 'Dog', 'Golden Retriever', '5 yrs', '🦮', 'mango', 'Professional greeter. Loves every human, equally and loudly.', 'Tail at max speed', [85, 95, 90, 40]],
  ['Pixel', 'Rabbit', 'Holland Lop', '1 yr', '🐇', 'mint', 'Binky champion of the living room.', 'Doing binkies', [97, 80, 88, 66]],
  ['Captain Kiwi', 'Bird', 'Indian Ringneck', '4 yrs', '🦜', 'mint', 'I repeat everything you said on that private call.', 'Gossiping', [70, 62, 35, 99]],
  ['Noodle', 'Dog', 'Dachshund', '4 yrs', '🐶', 'cosmic', 'Long boy. Short patience.', 'Digging to Narnia', [88, 91, 30, 97]],
  ['Luna Fluffernutter', 'Cat', 'Indie', '6 yrs', '🐱', 'cosmic', 'Night shift zoomies coordinator.', '3AM energy', [99, 55, 72, 90]],
  ['Tofu', 'Hamster', 'Syrian', '1 yr', '🐹', 'cotton', 'Cheeks full. Dreams fuller.', 'Hoarding', [76, 100, 84, 58]],
];

const POSTS = [
  [0, 'Stole one (1) entire paratha. The humans suspect nothing. Crumbs have been eaten as evidence.', '🫓', 'mango', 2],
  [1, 'Pushed the good mug off the shelf at 4AM. It was a personal growth moment.', '☕', 'cotton', 3],
  [2, 'NEW FRIEND ALERT. It was a mailbox. We are very close now.', '📮', 'mango', 5],
  [3, 'Today I did 14 binkies and only hit the sofa twice. Olympic committee, call me.', '🥕', 'mint', 7],
  [5, 'Dug a hole. Lost the bone. Dug another hole to find the first hole. Business is booming.', '🕳️', 'cosmic', 9],
  [6, 'Reminder: the hallway becomes a racetrack at exactly 3:07AM. Attendance is mandatory.', '🌙', 'cosmic', 12],
  [4, 'Learned a new word from dad\'s work meeting. Will be using it in front of grandma.', '🗣️', 'mint', 16],
  [7, 'Fit eleven sunflower seeds in my left cheek. Right cheek is reserved for investments.', '🌻', 'cotton', 22],
];

const PRODUCTS = [
  ['Cloud Nine Calming Bed', 'Beds', 2499, '☁️', 'Marshmallow-soft donut bed for deep dream naps.'],
  ['Galaxy Glow Collar', 'Wearables', 699, '🌌', 'Reflective collar that shines on night walks.'],
  ['Zoomies Rope Tugger', 'Toys', 349, '🪢', 'Chunky cotton rope for tug and teeth.'],
  ['Moon Cheese Chews', 'Treats', 299, '🧀', 'Single-protein dog chews with no added sugar.'],
  ['Tuna Comet Bites', 'Treats', 249, '🐟', 'Crunchy tuna treats for cats.'],
  ['Feather Rocket Wand', 'Toys', 279, '🚀', 'Interactive wand toy for indoor hunters.'],
  ['Pawdicure Nail Kit', 'Grooming', 599, '💅', 'Guarded clippers and a smoothing file.'],
  ['Bubble Bath Dream Shampoo', 'Grooming', 449, '🫧', 'Gentle, pH-balanced, tear-free pet shampoo.'],
  ['First Aid Paw Pack', 'Health', 1199, '🧰', 'Gauze, tape, saline, gloves and a tick remover.'],
  ['Pet Toothbrush Duo', 'Health', 229, '🪥', 'Finger brush and angled brush for home dental care.'],
  ['Rainbow Slow Feeder', 'Feeding', 549, '🌈', 'Maze bowl that slows down speedy eaters.'],
  ['Stargazer Travel Carrier', 'Travel', 1899, '🛸', 'Ventilated, cabin-size carrier for cats and small dogs.'],
];

const LESSONS = [
  ['Grooming', 'Brush teeth without a battle', '6 min', '🪥', 'pet tooth brushing at home tutorial', [
    'Use only pet toothpaste. Human toothpaste can contain xylitol or fluoride, which are harmful to pets.',
    'Let your pet lick a little paste from your finger for a few days.',
    'Rub a finger along the outer gums, then switch to a soft brush.',
    'Brush the outer surfaces in small circles for 30 to 60 seconds.',
    'Finish with praise and aim for daily brushing.']],
  ['Grooming', 'Nail trims with zero drama', '7 min', '💅', 'how to trim dog cat nails safely at home', [
    'Get your pet used to having paws touched, rewarding each touch.',
    'Find the quick, the pink area inside a light nail. On dark nails, trim tiny slivers.',
    'Cut below the quick at a slight angle, one nail at a time.',
    'Keep styptic powder or cornstarch nearby in case of bleeding.',
    'Stop if your pet is stressed. One paw per day is a win.']],
  ['Grooming', 'Bath time, the bubbly way', '8 min', '🫧', 'how to bathe a dog at home', [
    'Brush first to remove tangles and loose fur.',
    'Use lukewarm water and a non-slip mat.',
    'Lather with pet shampoo from the neck back, keeping it out of eyes and ears.',
    'Rinse thoroughly, since leftover shampoo causes itching.',
    'Towel dry and keep your pet warm until fully dry.']],
  ['Health', 'Vaccines 101', '5 min', '💉', 'puppy kitten vaccination schedule explained', [
    'Puppies and kittens usually start vaccines at 6 to 8 weeks.',
    'Boosters are commonly given every 3 to 4 weeks until about 16 weeks.',
    'Rabies timing depends on local law and your vet\'s advice.',
    'Adults need boosters on a schedule your vet sets.',
    'Log every dose in your Health Vault so you never miss one.']],
  ['Health', 'Foods that are dangerous', '6 min', '🚫', 'foods toxic to dogs and cats', [
    'Chocolate, caffeine, grapes, raisins and xylitol are dangerous for dogs.',
    'Onions, garlic and chives can damage red blood cells in dogs and cats.',
    'All parts of true lilies can cause kidney failure in cats.',
    'Cooked bones can splinter and cause internal injury.',
    'If your pet eats something risky, call a vet or poison helpline right away.']],
  ['Health', 'The 2-minute home health check', '4 min', '🩺', 'pet home health check', [
    'Eyes and nose should be clear, with no heavy discharge.',
    'Healthy gums are usually moist and pink.',
    'Ears should be clean, without a strong smell.',
    'Run your hands over the body to feel for new lumps or sore spots.',
    'Note changes in appetite, thirst, toilet habits or energy, and tell your vet.']],
  ['First Aid', 'Your first 5 minutes in an emergency', '6 min', '🚨', 'pet first aid emergency basics', [
    'Stay calm and make sure you are safe. Hurt animals can bite.',
    'Check breathing, responsiveness and bleeding.',
    'Press a clean cloth on any heavy bleeding.',
    'Call the nearest emergency vet and tell them you are coming.',
    'Move your pet gently on a flat surface or in a carrier.']],
  ['First Aid', 'Build a pet first-aid kit', '4 min', '🧰', 'pet first aid kit checklist', [
    'Pack gauze, non-stick bandages, medical tape and blunt scissors.',
    'Add saline, disposable gloves, a tick remover and a digital thermometer.',
    'Keep a soft muzzle, a towel and a spare leash.',
    'Save your vet and nearest emergency clinic numbers.',
    'Check expiry dates every six months.']],
  ['First Aid', 'Beat the heat', '5 min', '☀️', 'prevent heatstroke in dogs', [
    'Never leave a pet in a parked car, even for a few minutes.',
    'Walk at dawn or dusk. If pavement is too hot for your hand, it is too hot for paws.',
    'Always carry water and offer shade.',
    'Watch for heavy panting, drooling, weakness or vomiting.',
    'Cool with cool water, not ice, and go to the vet.']],
  ['Behaviour', 'Speak fluent tail', '6 min', '🐾', 'dog body language explained', [
    'A loose, wiggly body usually means relaxed and friendly.',
    'A wagging tail is not always happy. Check the whole body.',
    'Lip licking, yawning and whale eye can signal stress.',
    'Stiffness, a hard stare or growling means give space.',
    'Never punish a growl. It is your pet\'s polite warning.']],
  ['Behaviour', 'Loose-leash walking', '8 min', '🦮', 'loose leash walking training', [
    'Start indoors with few distractions and tasty treats.',
    'Reward your dog whenever they walk beside you.',
    'If the leash tightens, stop and wait.',
    'Move again as soon as the leash relaxes.',
    'Keep sessions short and add distractions slowly.']],
  ['Behaviour', 'Introducing a new pet', '7 min', '🤝', 'how to introduce a new pet to your pet', [
    'Give the new pet a separate, quiet room at first.',
    'Swap blankets so they learn each other\'s scent.',
    'Let them see each other through a gate or carrier.',
    'Keep first meetings short, calm and supervised.',
    'Provide separate food, water, beds and litter trays.']],
];

const CARETAKERS = [
  ['Cloud Nine Nanny', 'Kolkata', ['Day care', 'Walking'], 450, '🧑‍🍼', 4.9, 'Six years of dog walking and day care in a calm home.'],
  ['The Whisker Whisperer', 'Bengaluru', ['Home visits', 'Cat sitting'], 400, '🧙', 4.8, 'Cat specialist for shy and senior kitties.'],
  ['Zoomie Zone Walkers', 'Mumbai', ['Walking', 'Training'], 350, '🏃', 4.7, 'Energetic walks for high-drive dogs.'],
  ['Granny Marigold\'s Pet Stay', 'Delhi', ['Boarding', 'Day care'], 800, '👵', 5.0, 'Overnight home boarding with daily photo updates.'],
  ['Fur & Feather Friends', 'Pune', ['Home visits', 'Exotics'], 500, '🦸', 4.6, 'Comfortable with birds, rabbits and small pets.'],
  ['Moonlight Pet Sitters', 'Hyderabad', ['Overnight', 'Boarding'], 950, '🌙', 4.8, 'Overnight sitting in your home while you travel.'],
];

const VETS = [
  ['Dr. Marigold Sunbeam', 'General pet care', 'Dogs and cats', '🌼', 12],
  ['Dr. Orion Whiskerton', 'Feline medicine', 'Cats', '🌠', 9],
  ['Dr. Saffron Barkley', 'Skin and allergy', 'Dogs and cats', '🌺', 7],
  ['Dr. Pip Featherstone', 'Exotic pets', 'Birds, rabbits, small pets', '🪶', 15],
];

export function seed(db) {
  db.users = PETS.map(([name, species, breed, age, emoji, aura, bio, mood, [zoomies, snacks, floof, chaos]], i) => ({
    id: uid(), demo: true, role: 'pet', email: null, passHash: null, ownerName: 'Sample owner',
    pet: { name, species, breed, age, emoji, aura, bio, mood, stats: { zoomies, snacks, floof, chaos } },
    social: {}, following: [], sniffs: {}, treats: 40 + i * 25, quests: null, lessonsDone: [], vault: [],
    createdAt: hoursAgo(600 - i * 20),
  }));
  db.users.forEach((user, i) => {
    user.following = [db.users[(i + 1) % db.users.length].id, db.users[(i + 3) % db.users.length].id];
  });
  db.posts = POSTS.map(([owner, text, art, vibe, age], i) => ({
    id: uid(), userId: db.users[owner].id, text, art, vibe, image: null, createdAt: hoursAgo(age), hidden: false,
    boops: db.users.filter((_, u) => u !== owner && (u + i) % 3 !== 0).map((u) => u.id),
    comments: [],
  }));
  const quips = ['Legend behaviour.', 'Teach me your ways.', 'This is why I bark at night.', 'Absolute cinema.'];
  db.posts.slice(0, 4).forEach((post, i) => {
    const commenter = db.users[(i + 4) % db.users.length];
    if (commenter.id !== post.userId) post.comments.push({ id: uid(), userId: commenter.id, text: quips[i], createdAt: post.createdAt + 1_800_000 });
  });
  db.products = PRODUCTS.map(([name, category, price, emoji, description]) => ({ id: uid(), name, category, price, emoji, description, sample: true }));
  db.lessons = LESSONS.map(([playlist, title, duration, emoji, search, steps]) => ({ id: uid(), playlist, title, duration, emoji, search, steps, videoId: null }));
  db.caretakers = CARETAKERS.map(([name, city, services, rate, emoji, rating, bio]) => ({ id: uid(), name, city, services, rate, emoji, rating, bio, sample: true, status: 'approved', contact: '' }));
  db.vets = VETS.map(([name, specialty, treats, emoji, years]) => ({ id: uid(), name, specialty, treats, emoji, years, sample: true }));
  db.sos = [{
    id: uid(), userId: db.users[5].id, sample: true, petName: 'Button', species: 'Dog', area: 'Sample Park, Dreamtown',
    details: 'Example alert: small brown dog with a red collar, last seen near the fountain.', contact: '', status: 'lost', createdAt: hoursAgo(20),
  }];
}
