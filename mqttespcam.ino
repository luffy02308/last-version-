#include "esp_camera.h"
#include <WiFi.h>
#include "esp_http_server.h"
#include <Wire.h>
#include <BH1750.h>
#include <Adafruit_MLX90614.h>
#include "DHTesp.h"
#include <PubSubClient.h>
#include <ArduinoJson.h>

// ================= WIFI & MQTT =================
const char* WIFI_SSID = "iPhone de luffy";
const char* WIFI_PASS = "ileff123450";

const char* mqtt_server = "172.20.10.4";
const int mqtt_port = 1883;
const char* mqtt_topic_pub = "ded/sensors";
const char* mqtt_topic_sub = "ded/commands";

// ================= SENSOR PINS =================
#define I2C_SDA        15
#define I2C_SCL        14
#define DHT_PIN        13
#define BUZZER_PIN     12
#define VIBRATOR_PIN   2

// ================= CAMERA PINS =================
#define PWDN_GPIO_NUM     32
#define RESET_GPIO_NUM    -1
#define XCLK_GPIO_NUM      0
#define SIOD_GPIO_NUM     26
#define SIOC_GPIO_NUM     27
#define Y9_GPIO_NUM       35
#define Y8_GPIO_NUM       34
#define Y7_GPIO_NUM       39
#define Y6_GPIO_NUM       36
#define Y5_GPIO_NUM       21
#define Y4_GPIO_NUM       19
#define Y3_GPIO_NUM       18
#define Y2_GPIO_NUM        5
#define VSYNC_GPIO_NUM    25
#define HREF_GPIO_NUM     23
#define PCLK_GPIO_NUM     22

// ================= TIMING =================
#define PUBLISH_INTERVAL_MS  10000UL

// ================= DELTA THRESHOLDS =================
#define DELTA_TEMP      0.3f
#define DELTA_HUMIDITY  1.0f
#define DELTA_LUX       5.0f
#define DELTA_EYE_TEMP  0.2f

// ================= OBJECTS =================
BH1750 lightMeter;
Adafruit_MLX90614 mlx = Adafruit_MLX90614();
DHTesp dht;

WiFiClient espClient;
PubSubClient client(espClient);
httpd_handle_t stream_httpd = NULL;

// ================= STATE =================
unsigned long lastPublishTime  = 0;
unsigned long lastMqttAttempt  = 0;

float lastTemp     = -999.0f;
float lastHumidity = -999.0f;
float lastLux      = -999.0f;
float lastEyeTemp  = -999.0f;

// ================= MQTT CALLBACK =================
void callback(char* topic, byte* payload, unsigned int length) {
  String message = "";
  for (unsigned int i = 0; i < length; i++) message += (char)payload[i];
  Serial.print("MQTT Command: ");
  Serial.println(message);

  if (message == "SEVERE") {
    digitalWrite(VIBRATOR_PIN, HIGH);
    digitalWrite(BUZZER_PIN,   HIGH);
  } else if (message == "MODERATE") {
    digitalWrite(VIBRATOR_PIN, HIGH);
    digitalWrite(BUZZER_PIN,   LOW);
  } else {
    digitalWrite(VIBRATOR_PIN, LOW);
    digitalWrite(BUZZER_PIN,   LOW);
  }
}

// ================= WIFI =================
void connectWiFi() {
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  Serial.print("Connecting to WiFi");
  while (WiFi.status() != WL_CONNECTED) { delay(500); Serial.print("."); }
  Serial.println("\nWiFi Connected");
  Serial.print("IP: "); Serial.println(WiFi.localIP());
}

// ================= MQTT (non-blocking) =================
void reconnectMQTT() {
  if (client.connected()) return;

  unsigned long now = millis();
  if (now - lastMqttAttempt < 5000UL) return;
  lastMqttAttempt = now;

  Serial.print("Connecting MQTT...");
  if (client.connect("ESP32CAM_Client")) {
    Serial.println(" connected");
    client.subscribe(mqtt_topic_sub);
  } else {
    Serial.print(" failed rc=");
    Serial.println(client.state());
  }
}

// ================= STREAM HANDLER =================
static esp_err_t stream_handler(httpd_req_t *req) {
  camera_fb_t* fb = NULL;
  esp_err_t res   = ESP_OK;
  char part_buf[64];

  static const char* _STREAM_CONTENT_TYPE =
    "multipart/x-mixed-replace;boundary=frame";
  static const char* _STREAM_BOUNDARY = "\r\n--frame\r\n";
  static const char* _STREAM_PART =
    "Content-Type: image/jpeg\r\nContent-Length: %u\r\n\r\n";

  res = httpd_resp_set_type(req, _STREAM_CONTENT_TYPE);
  if (res != ESP_OK) return res;
  httpd_resp_set_hdr(req, "Access-Control-Allow-Origin", "*");

  while (true) {
    fb = esp_camera_fb_get();
    if (!fb) {
      res = ESP_FAIL;
    } else {
      res = httpd_resp_send_chunk(req, _STREAM_BOUNDARY, strlen(_STREAM_BOUNDARY));
      if (res == ESP_OK) {
        size_t hlen = snprintf(part_buf, sizeof(part_buf), _STREAM_PART, fb->len);
        res = httpd_resp_send_chunk(req, part_buf, hlen);
      }
      if (res == ESP_OK) {
        res = httpd_resp_send_chunk(req, (const char*)fb->buf, fb->len);
      }
      esp_camera_fb_return(fb);
    }
    if (res != ESP_OK) break;
  }
  return res;
}

// ================= START CAMERA SERVER =================
void startCameraServer() {
  httpd_config_t config = HTTPD_DEFAULT_CONFIG();
  config.server_port = 81;

  httpd_uri_t stream_uri = {
    .uri      = "/stream",
    .method   = HTTP_GET,
    .handler  = stream_handler,
    .user_ctx = NULL
  };

  if (httpd_start(&stream_httpd, &config) == ESP_OK) {
    httpd_register_uri_handler(stream_httpd, &stream_uri);
    Serial.println("Camera stream started on port 81");
  }
}

// ================= HELPERS =================
bool significantChange(float current, float last, float threshold) {
  return (last < -998.0f) || (fabsf(current - last) >= threshold);
}

// ================= SETUP =================
void setup() {
  Serial.begin(115200);

  pinMode(BUZZER_PIN,   OUTPUT); digitalWrite(BUZZER_PIN,   LOW);
  pinMode(VIBRATOR_PIN, OUTPUT); digitalWrite(VIBRATOR_PIN, LOW);

  Wire.begin(I2C_SDA, I2C_SCL);
  lightMeter.begin(BH1750::CONTINUOUS_HIGH_RES_MODE);
  mlx.begin();
  dht.setup(DHT_PIN, DHTesp::DHT22);

  camera_config_t config;
  config.ledc_channel  = LEDC_CHANNEL_0;
  config.ledc_timer    = LEDC_TIMER_0;
  config.pin_d0        = Y2_GPIO_NUM;
  config.pin_d1        = Y3_GPIO_NUM;
  config.pin_d2        = Y4_GPIO_NUM;
  config.pin_d3        = Y5_GPIO_NUM;
  config.pin_d4        = Y6_GPIO_NUM;
  config.pin_d5        = Y7_GPIO_NUM;
  config.pin_d6        = Y8_GPIO_NUM;
  config.pin_d7        = Y9_GPIO_NUM;
  config.pin_xclk      = XCLK_GPIO_NUM;
  config.pin_pclk      = PCLK_GPIO_NUM;
  config.pin_vsync     = VSYNC_GPIO_NUM;
  config.pin_href      = HREF_GPIO_NUM;
  config.pin_sscb_sda  = SIOD_GPIO_NUM;
  config.pin_sscb_scl  = SIOC_GPIO_NUM;
  config.pin_pwdn      = PWDN_GPIO_NUM;
  config.pin_reset     = RESET_GPIO_NUM;
  config.xclk_freq_hz  = 20000000;
  config.pixel_format  = PIXFORMAT_JPEG;

  if (psramFound()) {
    config.frame_size   = FRAMESIZE_VGA;
    config.jpeg_quality = 10;
    config.fb_count     = 2;
  } else {
    config.frame_size   = FRAMESIZE_QVGA;
    config.jpeg_quality = 12;
    config.fb_count     = 1;
  }

  esp_err_t err = esp_camera_init(&config);
  if (err != ESP_OK) {
    Serial.printf("Camera init failed: 0x%x\n", err);
    return;
  }
  Serial.println("Camera initialized");

  connectWiFi();
  client.setServer(mqtt_server, mqtt_port);
  client.setCallback(callback);
  startCameraServer();

  Serial.print("Stream URL: http://");
  Serial.print(WiFi.localIP());
  Serial.println(":81/stream");
}

// ================= LOOP =================
void loop() {
  // WiFi watchdog
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("WiFi lost — reconnecting...");
    WiFi.reconnect();
    delay(500);
    return;
  }

  // Non-blocking MQTT keep-alive
  reconnectMQTT();
  client.loop();

  // Sensor publish on interval
  unsigned long now = millis();
  if (now - lastPublishTime < PUBLISH_INTERVAL_MS) return;
  lastPublishTime = now;

  // Read sensors
  float lux      = lightMeter.readLightLevel();
  float eye_temp = mlx.readObjectTempC();
  TempAndHumidity dhtData = dht.getTempAndHumidity();
  float temp     = dhtData.temperature;
  float humidity = dhtData.humidity;

  // Guard against bad DHT reads
  if (isnan(temp) || isnan(humidity)) {
    Serial.println("DHT read failed — skipping");
    lastPublishTime -= 2000UL;  // retry in 2s
    return;
  }

  // Delta filter
  bool changed =
    significantChange(temp,     lastTemp,     DELTA_TEMP)     ||
    significantChange(humidity, lastHumidity, DELTA_HUMIDITY) ||
    significantChange(lux,      lastLux,      DELTA_LUX)      ||
    significantChange(eye_temp, lastEyeTemp,  DELTA_EYE_TEMP);

  if (!changed) {
    Serial.println("No significant change — skipping publish");
    return;
  }

  lastTemp     = temp;
  lastHumidity = humidity;
  lastLux      = lux;
  lastEyeTemp  = eye_temp;

  // Build and publish JSON
  StaticJsonDocument<256> doc;
  doc["temperature"] = temp;
  doc["humidity"]    = humidity;
  doc["lux"]         = lux;
  doc["eye_temp"]    = eye_temp;

  char buffer[256];
  serializeJson(doc, buffer);

  if (client.connected()) {
    client.publish(mqtt_topic_pub, buffer);
    Serial.print("Published: ");
    Serial.println(buffer);
  } else {
    Serial.println("MQTT not connected — publish skipped");
  }
}