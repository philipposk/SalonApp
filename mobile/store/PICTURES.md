# Store pictures

Made by `scripts/make-store-pictures.mjs` (see its first lines). Six pictures per language, in this order:
home, colour try-on, booking, day and time, my appointments with the reminder, the salon and the team.

| | Size | Where |
| --- | --- | --- |
| App Store, iPhone 6.9" | 1320 × 2868 JPEG | `app-store/el`, `app-store/en` |
| Google Play, phone | 1080 × 1920 JPEG | `play/el`, `play/en` |
| Google Play, feature graphic | 1024 × 500 PNG | `play/feature-1024x500-el.png`, `-en.png` |

`strip-el.jpg` and `strip-en.jpg` next to them show the six side by side. The app is iPhone only, so no iPad pictures are needed.

## Rules the pictures follow (checked 30 Dec 2026)

Apple, [screenshot specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications)
and [asset best practices](https://developer.apple.com/app-store/asset-best-practices/):

- One size is enough for all iPhones: 6.9" (1320 × 2868). Up to 10 pictures, JPEG or PNG, no transparency.
- Search results show the first three, so the strongest come first: what the app is, the try-on, booking.
- The app in use, in the order a person would use it. A short phrase per picture, in each language.
- No prices of the app, web addresses, awards, other stores' logos or "download now".

Google, [preview assets](https://support.google.com/googleplay/android-developer/answer/9866151):

- 2 to 8 phone pictures, 9:16. At least four at 1080 px or more to be shown large in recommendations.
- Real screens of the app. The caption takes no more than a fifth of the picture. No "best", "free", "new", "#1", no calls to action.
- No real device drawn around the screen (it dates quickly): the screens sit in a plain rounded frame.
- Feature graphic: the main thing in the middle, no phone, not a copy of the app icon, not pure white or black.

What makes them one set: the marble and the burgundy ribbon are drawn once across all six and then cut, so they
join up when someone swipes. Captions change place from top to bottom so the row has a rhythm.

## Alt text for Google Play (140 characters at most)

| | Greek | English |
| --- | --- | --- |
| 1 | Αρχική οθόνη του Emily Nail Bar με το κουμπί για ραντεβού | Emily Nail Bar home screen with the button to book |
| 2 | Δοκιμή κόκκινου χρώματος πάνω σε φωτογραφία χεριού | Trying a red shade on a photo of a hand |
| 3 | Λίστα υπηρεσιών με τιμές, επιλεγμένο το μανικιούρ ημιμόνιμο | List of services with prices, gel manicure chosen |
| 4 | Επιλογή ημέρας και ώρας για το ραντεβού | Choosing the day and time of the appointment |
| 5 | Τα ραντεβού μου, με υπενθύμιση μία μέρα πριν | My appointments, with a reminder the day before |
| 6 | Φωτογραφίες του χώρου και η ομάδα του σαλονιού | Photos of the salon and its team |
| Feature graphic | Το λογότυπο Emily Nail Bar πάνω σε ροζ μάρμαρο | The Emily Nail Bar logo on pink marble |
