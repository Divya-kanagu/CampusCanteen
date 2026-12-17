# Campus Canteen Ordering System (PWA)

Built with only **HTML, CSS and JavaScript** (no frameworks, no build step).

```
CampusCanteenPWA/
├── index.html          # all screens (home, menu, cart, confirmation, orders, login, admin)
├── style.css           # responsive, mobile-first styling
├── script.js           # app logic, router, cart, orders, notifications, data layer
├── manifest.json       # makes the app installable
├── service-worker.js   # offline caching
└── images/             # app icons (192 and 512 px)
```

## Run it

A service worker only works on `http://localhost` or `https://`, so do not open `index.html` by double-clicking. Start a tiny server in this folder:

```
python -m http.server 8000
```

Then open http://localhost:8000 in Google Chrome. (VS Code "Live Server" also works.)

## Two modes

| Mode | When | Data stored in |
|------|------|----------------|
| **Demo** (default) | `FIREBASE_CONFIG` in `script.js` is empty | Browser Local Storage |
| **Firebase** | You paste your Firebase web config | Firebase Authentication + Cloud Firestore |

### Demo mode logins
- Admin: `admin@canteen.com` / `admin123`
- Students: use **Register** with any email.
- To see student and admin side by side, open the app in two browser tabs (log in as a student in one, as admin in the other). Status changes appear live in the student tab.

## Step 6: connect Firebase

1. Go to https://console.firebase.google.com and create a project.
2. **Build → Authentication → Sign-in method**: enable **Email/Password**.
3. **Build → Firestore Database**: create a database.
4. **Project settings → Your apps → Web app (`</>`)**: copy the config values into `FIREBASE_CONFIG` at the top of `script.js`.
5. Register an account in the app, then in the Firestore console open `users/<that user's uid>` and change `role` from `student` to `admin`.
6. Log in as that admin and use **Admin → Manage menu** to add the food items.
7. Paste these rules in **Firestore → Rules**:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isAdmin() {
      return request.auth != null &&
        get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role == 'admin';
    }
    match /users/{uid} {
      allow read: if request.auth != null && (request.auth.uid == uid || isAdmin());
      allow create: if request.auth != null && request.auth.uid == uid
                    && request.resource.data.role == 'student';
    }
    match /foods/{id} {
      allow read: if true;
      allow write: if isAdmin();
    }
    match /orders/{id} {
      allow create: if request.auth != null
                    && request.resource.data.userId == request.auth.uid
                    && request.resource.data.status == 'Pending';
      allow read: if request.auth != null && (resource.data.userId == request.auth.uid || isAdmin());
      allow update: if isAdmin();
    }
  }
}
```

Collections used: `users`, `foods`, `orders`.

## Step 7: test with Chrome DevTools (F12)

| Check | How |
|-------|-----|
| Responsive design | Toggle device toolbar (Ctrl+Shift+M), try phone and tablet sizes |
| Installation | **Application → Manifest** should show no errors; click **Install app** in the header or the install icon in the address bar |
| Service worker | **Application → Service Workers** shows it as *activated and running* |
| Offline | Tick **Offline** under Service Workers (or Network tab), then reload. The menu still opens and a banner says you are offline |
| Order placement | Add items, open Cart, Login, Place order, note the token |
| Data storage | Demo: **Application → Local Storage** (`cc_orders`, `cc_foods`). Firebase: check the `orders` collection in the console |
| Notifications | On the Orders page click **Enable notifications**, then change the order status from the admin tab |

## Notes
- Local Storage holds the cart (and, in demo mode, all data). Demo passwords are hashed but this is **for learning only**, not real security.
- When you change any cached file, bump `CACHE_NAME` in `service-worker.js` (for example to `campus-canteen-v2`) so users receive the update.
- Push notifications here are shown while the app is open or in the background; true "app closed" push needs Firebase Cloud Messaging and a server, which is beyond these three technologies.
