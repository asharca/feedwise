import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.compose.compiler)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.ksp)
}

val appVersion = providers.fileContents(rootProject.layout.projectDirectory.file("../app-version.xcconfig"))
    .asText.map { text ->
        val properties = Properties().apply { text.reader().use { load(it) } }
        properties.getProperty("MARKETING_VERSION")
    }.get()
require(appVersion.matches(Regex("""[1-9][0-9]{3}\.([1-9]|1[0-2])\.[1-9][0-9]?"""))) {
    "Expected YYYY.M.release (1–99) in app-version.xcconfig"
}

android {
    namespace = "top.ashark.feedwise"
    compileSdk {
        version = release(37) {
            minorApiLevel = 2
        }
    }

    defaultConfig {
        applicationId = "top.ashark.feedwise"
        minSdk = 26
        targetSdk = 36
        versionName = appVersion
        versionCode = appVersion.split('.').fold(0) { code, part -> code * 100 + part.toInt() }
        val updates = providers.gradleProperty("updateManifestUrl")
            .getOrElse("https://github.com/asharca/feedwise/releases/download/updates/android.json")
        buildConfigField("String", "UPDATE_MANIFEST_URL", "\"$updates\"")
    }

    signingConfigs {
        val keystore = providers.environmentVariable("ANDROID_KEYSTORE_FILE").orNull
        if (keystore != null) {
            create("release") {
                val password = providers.environmentVariable("ANDROID_KEYSTORE_PASSWORD").get()
                storeFile = file(keystore)
                storePassword = password
                keyAlias = "feedwise"
                keyPassword = password
            }
        }
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".debug"
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.findByName("release")
        }
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    testOptions {
        unitTests.isIncludeAndroidResources = true
    }
}

ksp {
    arg("room.schemaLocation", "$projectDir/schemas")
}

dependencies {
    implementation(libs.core.ktx)
    implementation(libs.activity.compose)
    implementation(libs.lifecycle.process)
    implementation(libs.browser)
    implementation(libs.work)
    implementation(libs.glance.appwidget)
    implementation(libs.glance.material3)
    implementation(platform(libs.compose.bom))
    implementation(libs.compose.material3)
    implementation(libs.compose.icons)
    debugImplementation(libs.compose.tooling)
    implementation(libs.room.runtime)
    implementation(libs.room.ktx)
    ksp(libs.room.compiler)
    implementation(libs.serialization.json)
    implementation(libs.coroutines.android)
    implementation(libs.okhttp)
    implementation(libs.coil.compose)
    implementation(libs.coil.okhttp)
    implementation(libs.unifiedpush)
    implementation(libs.unifiedpush.fcm)

    testImplementation(libs.junit)
    testImplementation(libs.robolectric)
    testImplementation(libs.androidx.test.core)
}
