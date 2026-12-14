import java.security.MessageDigest

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}
android {
    namespace = "dev.realityengine.lab"
    compileSdk = 35
    defaultConfig {
        applicationId = "dev.realityengine.lab"
        minSdk = 26
        targetSdk = 35
        versionCode = 4
        versionName = "0.4.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        ndk { abiFilters += listOf("arm64-v8a", "x86_64") }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    sourceSets["main"].assets.srcDir("../../dist")
    sourceSets["androidTest"].assets.srcDir("build/generated/testImages")
    androidResources.noCompress += "task"
}

val verifyLabAssets = tasks.register("verifyLabAssets") {
    val web = project.file("../../dist")
    val model = project.file("src/main/assets/hand_landmarker.task")
    val required = listOf("index.html", "lab.js", "lab.css").map { web.resolve(it) }
    doLast {
        check(required.all { it.isFile && it.length() > 0 }) {
            "Build the offline workbench first with npm run build from the RealityEngineLab folder."
        }
        val sha = MessageDigest.getInstance("SHA-256").digest(model.readBytes())
        check(sha.joinToString("") { "%02x".format(it) } ==
            "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1") {
            "Unexpected hand_landmarker.task. Restore the bundled model before building."
        }
    }
}
tasks.named("preBuild") { dependsOn(verifyLabAssets) }

dependencies {
    testImplementation("junit:junit:4.13.2")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.camera:camera-core:1.4.2")
    implementation("androidx.camera:camera-camera2:1.4.2")
    implementation("androidx.camera:camera-lifecycle:1.4.2")
    implementation("com.google.mediapipe:tasks-vision:0.10.35")
    androidTestImplementation("androidx.test:runner:1.6.2")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
}
