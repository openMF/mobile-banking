# Android icon and splash screen

The pictures are in `brands/<id>/resources/`. `npm run android:deploy` creates the Android files from them with
`@capacitor/assets`, the first time and every time that the brand or one of the pictures changes. Git ignores the result.
