# What the shrinker must not take out of a release build. The libraries bring
# their own rules; only what those miss is here.

# The advertising software brings WorkManager 2.7, whose rules are older than
# the shrinker: they keep these classes but no longer their constructors, which
# are called by name. Without them the app closes as soon as it is opened.
-keep class * extends androidx.room.RoomDatabase { <init>(); }
-keep class * extends androidx.work.InputMerger { <init>(); }

# Line numbers in a crash report, and no file names.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
