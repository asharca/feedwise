package top.ashark.feedwise.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import top.ashark.feedwise.Graph
import top.ashark.feedwise.R

@Composable
fun LoginScreen(graph: Graph) {
    val auth = graph.auth
    val context = LocalContext.current
    var serverUrl by rememberSaveable { mutableStateOf(graph.preferences.serverUrl) }
    var email by rememberSaveable { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var showsPassword by remember { mutableStateOf(false) }

    fun submit() {
        graph.scope.launch { auth.signIn(serverUrl, email, password) }
    }

    Surface(Modifier.fillMaxSize()) {
        Box(Modifier.safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()), Alignment.TopCenter) {
            Column(
                Modifier.widthIn(max = 420.dp).fillMaxWidth().padding(24.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Image(
                    painterResource(R.drawable.ic_launcher_foreground),
                    null,
                    Modifier.padding(top = 32.dp).size(88.dp).clip(RoundedCornerShape(24.dp))
                        .background(Brush.verticalGradient(listOf(Color(0xFF0A84EE), Color(0xFF0262B8)))).scale(1.5f),
                )
                Text("Feedwise", style = MaterialTheme.typography.headlineLarge)
                Text(
                    "自托管全网信息聚合与阅读平台",
                    Modifier.padding(bottom = 12.dp),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                OutlinedTextField(
                    serverUrl, { serverUrl = it }, Modifier.fillMaxWidth(),
                    label = { Text("服务器地址") },
                    supportingText = if (serverUrl.trim().startsWith("http://", ignoreCase = true)) {
                        { Text("HTTP 不加密，密码可能被同一网络中的人看到") }
                    } else {
                        null
                    },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, imeAction = ImeAction.Next),
                )
                OutlinedTextField(
                    email, { email = it },
                    Modifier.fillMaxWidth().semantics { contentType = ContentType.EmailAddress },
                    label = { Text("邮箱") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Next),
                )
                OutlinedTextField(
                    password, { password = it },
                    Modifier.fillMaxWidth().semantics { contentType = ContentType.Password },
                    label = { Text("密码") },
                    singleLine = true,
                    visualTransformation = if (showsPassword) VisualTransformation.None else PasswordVisualTransformation(),
                    trailingIcon = {
                        IconAction(
                            if (showsPassword) "隐藏密码" else "显示密码",
                            if (showsPassword) Icons.Outlined.VisibilityOff else Icons.Outlined.Visibility,
                        ) { showsPassword = !showsPassword }
                    },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done),
                    keyboardActions = KeyboardActions { submit() },
                )
                auth.errorMessage?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                Button(::submit, Modifier.fillMaxWidth(), enabled = !auth.isBusy) {
                    Text(if (auth.isBusy) "正在登录…" else "登录")
                }
                OutlinedButton(
                    { auth.beginBrowserSignIn(serverUrl)?.let(context::openWeb) },
                    Modifier.fillMaxWidth(),
                    enabled = !auth.isBusy,
                ) { Text("使用浏览器 / Google 登录") }
            }
        }
    }
}
