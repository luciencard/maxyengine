// Rendu Vulkan 1.3 de MaxyEngine (tranche 1). Licence MIT. L'interface est décrite dans include/maxy_rendu.h.
// Trois passes : ombre du soleil, objets et ciel en lumière réelle (RGBA16F), puis image finale (ACES, sRGB).
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#define UNICODE
#define _WIN32_WINNT 0x0A00
#define VK_NO_PROTOTYPES
#define VK_USE_PLATFORM_WIN32_KHR
#include <windows.h>
#include <vulkan/vulkan.h>
#include <cstdio>
#include <cstdlib>
#include <cstdarg>
#include <cstring>
#include <cstddef>
#include <functional>
#include <string>
#include <vector>
#include "../include/maxy_rendu.h"
#include "shaders_spv.h"        // fabriqué par construire.mjs
#include <cmath>
#include <algorithm>
#define STB_IMAGE_IMPLEMENTATION
#define STB_IMAGE_STATIC
#define STBI_ONLY_JPEG
#define STBI_ONLY_PNG
#define STBI_ONLY_HDR
#define STBI_NO_STDIO
#define STBI_MAX_DIMENSIONS 16384
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wunused-function"
#include "tiers/stb_image.h"
#pragma clang diagnostic pop

static_assert(sizeof(MxrSommet) == 32 && sizeof(MxrInstance) == 64 && sizeof(MxrRayon) == sizeof(VkAccelerationStructureInstanceKHR) && sizeof(MxrLot) == 16 && sizeof(MxrVue) == 256 && sizeof(MxrConfig) == 40 && sizeof(MxrTampons) == 40 && sizeof(MxrStats) == 48 && sizeof(MxrMatiere) == 80 && sizeof(MxrLumiere) == 48 && sizeof(MxrSoleilPhoto) == 32);
static_assert(offsetof(MxrInstance, couleur) == 48 && offsetof(MxrInstance, rugo_metal) == 56 && offsetof(MxrVue, camera) == 128 && offsetof(MxrVue, ciel_photo) == 224 && offsetof(MxrStats, triangles) == 40 && offsetof(MxrMatiere, uv) == 48);

#define FONCTIONS_GLOBALES(X) X(vkCreateInstance)
#define FONCTIONS_INSTANCE(X) X(vkDestroyInstance) X(vkEnumeratePhysicalDevices) X(vkGetPhysicalDeviceProperties) X(vkGetPhysicalDeviceProperties2) X(vkEnumerateDeviceExtensionProperties) X(vkGetPhysicalDeviceFeatures2) X(vkGetPhysicalDeviceMemoryProperties) X(vkGetPhysicalDeviceFormatProperties) \
  X(vkGetPhysicalDeviceQueueFamilyProperties) X(vkCreateDevice) X(vkGetDeviceProcAddr) X(vkCreateWin32SurfaceKHR) X(vkDestroySurfaceKHR) X(vkGetPhysicalDeviceSurfaceSupportKHR) \
  X(vkGetPhysicalDeviceSurfaceCapabilitiesKHR) X(vkGetPhysicalDeviceSurfaceFormatsKHR) X(vkGetPhysicalDeviceSurfacePresentModesKHR) X(vkCreateDebugUtilsMessengerEXT) X(vkDestroyDebugUtilsMessengerEXT)
#define FONCTIONS_APPAREIL(X) X(vkDestroyDevice) X(vkGetDeviceQueue) X(vkDeviceWaitIdle) X(vkCreateSwapchainKHR) X(vkDestroySwapchainKHR) X(vkGetSwapchainImagesKHR) X(vkAcquireNextImageKHR) X(vkQueuePresentKHR) \
  X(vkCreateImageView) X(vkDestroyImageView) X(vkCreateImage) X(vkDestroyImage) X(vkGetImageMemoryRequirements) X(vkBindImageMemory) X(vkCreateBuffer) X(vkDestroyBuffer) X(vkGetBufferMemoryRequirements) \
  X(vkBindBufferMemory) X(vkAllocateMemory) X(vkFreeMemory) X(vkMapMemory) X(vkCreateCommandPool) X(vkDestroyCommandPool) X(vkAllocateCommandBuffers) X(vkResetCommandPool) X(vkBeginCommandBuffer) X(vkEndCommandBuffer) \
  X(vkQueueSubmit2) X(vkQueueWaitIdle) X(vkCreateFence) X(vkDestroyFence) X(vkWaitForFences) X(vkResetFences) X(vkCreateSemaphore) X(vkDestroySemaphore) X(vkCreateSampler) X(vkDestroySampler) \
  X(vkCreateDescriptorSetLayout) X(vkDestroyDescriptorSetLayout) X(vkCreateDescriptorPool) X(vkDestroyDescriptorPool) X(vkAllocateDescriptorSets) X(vkUpdateDescriptorSets) X(vkCreatePipelineLayout) X(vkDestroyPipelineLayout) \
  X(vkCreateGraphicsPipelines) X(vkDestroyPipeline) X(vkCreateShaderModule) X(vkDestroyShaderModule) X(vkCreateQueryPool) X(vkDestroyQueryPool) X(vkGetQueryPoolResults) X(vkCmdResetQueryPool) X(vkCmdWriteTimestamp2) \
  X(vkCmdPipelineBarrier2) X(vkCmdBeginRendering) X(vkCmdEndRendering) X(vkCmdBindPipeline) X(vkCmdBindDescriptorSets) X(vkCmdSetViewport) X(vkCmdSetScissor) X(vkCmdBindVertexBuffers) X(vkCmdBindIndexBuffer) \
  X(vkCmdDrawIndexed) X(vkCmdDraw) X(vkCmdCopyBuffer) X(vkCmdCopyImageToBuffer) X(vkGetBufferDeviceAddress) X(vkCreateComputePipelines) X(vkCmdDispatch) X(vkCmdPushConstants) X(vkCmdClearColorImage) X(vkCmdCopyBufferToImage) X(vkCmdBlitImage) X(vkCmdSetCullMode)
#define FONCTIONS_RAYONS(X) X(vkCreateAccelerationStructureKHR) X(vkDestroyAccelerationStructureKHR) X(vkGetAccelerationStructureBuildSizesKHR) X(vkCmdBuildAccelerationStructuresKHR) X(vkGetAccelerationStructureDeviceAddressKHR)
#define X(f) static PFN_##f f;
static PFN_vkGetInstanceProcAddr vkGetInstanceProcAddr;
FONCTIONS_GLOBALES(X) FONCTIONS_INSTANCE(X) FONCTIONS_APPAREIL(X) FONCTIONS_RAYONS(X)
#undef X

static std::string g_erreur;
static uint32_t g_defauts = 0;                       // messages des couches de validation
static bool echec(const char* f, ...) { char t[600]; va_list a; va_start(a, f); vsnprintf(t, sizeof t, f, a); va_end(a); g_erreur = t; return false; }
#define VK(appel) do { VkResult r_ = (appel); if (r_ != VK_SUCCESS) return echec("%s : erreur Vulkan %d", #appel, (int)r_); } while (0)

struct Tampon { VkBuffer b = VK_NULL_HANDLE; VkDeviceMemory m = VK_NULL_HANDLE; void* p = nullptr; VkDeviceSize taille = 0; };
struct Image { VkImage i = VK_NULL_HANDLE; VkDeviceMemory m = VK_NULL_HANDLE; VkImageView v = VK_NULL_HANDLE; };
struct Structure { VkAccelerationStructureKHR a = VK_NULL_HANDLE; VkDeviceAddress adresse = 0; Tampon t; };
struct Maillage { uint32_t premier_indice, n_indices; int32_t base; uint32_t options; Structure bas; };
struct EnVol { VkCommandPool pool = VK_NULL_HANDLE; VkCommandBuffer cmd = VK_NULL_HANDLE; VkFence fini = VK_NULL_HANDLE; VkSemaphore prete = VK_NULL_HANDLE; Tampon vue, instances, visibles, rayons, lumieres, brouillon; Structure monde; VkDescriptorSet jeu = VK_NULL_HANDLE; VkQueryPool temps = VK_NULL_HANDLE; bool mesure = false; uint32_t dessins = 0; uint64_t triangles = 0; };

struct MxrRendu {
  MxrConfig c{}; HWND fenetre = nullptr; bool fermer = false; HMODULE dll = nullptr;
  VkInstance instance = VK_NULL_HANDLE; VkDebugUtilsMessengerEXT messager = VK_NULL_HANDLE; VkSurfaceKHR surface = VK_NULL_HANDLE; VkPhysicalDevice carte = VK_NULL_HANDLE; VkDevice d = VK_NULL_HANDLE; VkQueue file = VK_NULL_HANDLE; uint32_t famille = 0;
  VkPhysicalDeviceProperties prop{}; VkPhysicalDeviceMemoryProperties mem{};
  VkSwapchainKHR chaine = VK_NULL_HANDLE; VkFormat format = VK_FORMAT_B8G8R8A8_UNORM; VkExtent2D taille{}; std::vector<VkImage> images; std::vector<VkImageView> vues; std::vector<VkSemaphore> dessinees; uint32_t courante = 0;
  Image lumiere, profondeur, ombre; VkSampler lisse = VK_NULL_HANDLE, compare = VK_NULL_HANDLE;
  VkDescriptorSetLayout disposition = VK_NULL_HANDLE; VkDescriptorPool jeux = VK_NULL_HANDLE; VkPipelineLayout plan = VK_NULL_HANDLE; VkPipeline p_ombre = VK_NULL_HANDLE, p_objet = VK_NULL_HANDLE, p_ciel = VK_NULL_HANDLE, p_image = VK_NULL_HANDLE;
  EnVol vol[MXR_IMAGES_EN_VOL]; uint32_t n = 0; bool ouverte = false;
  Tampon sommets, indices; uint32_t n_sommets = 0, n_indices = 0; std::vector<Maillage> maillages;
  MxrStats stats{}; double attente = 0; std::string capture; Tampon lecture;
  bool rt = false; VkDeviceSize aligne = 256; Tampon table; Image position[2], normale[2], indirect[2], moments[2], filtre[2], matiere, reflet[2], finale[2], guide; VkPipeline p_objet_rt = VK_NULL_HANDLE, p_ciel_rt = VK_NULL_HANDLE, c_indirect = VK_NULL_HANDLE, c_filtre = VK_NULL_HANDLE, c_compose = VK_NULL_HANDLE, c_lisse = VK_NULL_HANDLE; float avant[16]{}; uint32_t compte = 0; const bool etapes = getenv("MAXY_ETAPES") != nullptr; double somme_etapes[7]{}; uint32_t n_etapes = 0;      // MAXY_ETAPES=1 : temps de chaque étape, écrit à la fermeture
  VkPipeline p_ombre_masque = VK_NULL_HANDLE, p_objet_masque = VK_NULL_HANDLE, p_objet_rt_masque = VK_NULL_HANDLE, p_avant = VK_NULL_HANDLE;
  VkDescriptorSetLayout disposition2 = VK_NULL_HANDLE; VkDescriptorPool jeux2 = VK_NULL_HANDLE; VkDescriptorSet jeu2 = VK_NULL_HANDLE; Tampon matieres; uint32_t n_matieres = 1; std::vector<Image> textures; Image photo; VkSampler repete[9]{}, s_photo = VK_NULL_HANDLE; float finesse = 1;
};
static const VkDeviceSize MAX_SOMMETS = 4u << 20, MAX_INDICES = 16u << 20, MAX_MAILLAGES = 4096;
static const uint32_t MAX_MATIERES = 4096, MAX_TEXTURES = 2048;
static double maintenant() { static LARGE_INTEGER f = [] { LARGE_INTEGER x; QueryPerformanceFrequency(&x); return x; }(); LARGE_INTEGER t; QueryPerformanceCounter(&t); return t.QuadPart * 1000.0 / f.QuadPart; }

static LRESULT CALLBACK proc(HWND h, UINT m, WPARAM w, LPARAM l) {
  auto* r = (MxrRendu*)GetWindowLongPtrW(h, GWLP_USERDATA);
  if (r && (m == WM_CLOSE || (m == WM_KEYDOWN && w == VK_ESCAPE))) { r->fermer = true; return 0; }
  return DefWindowProcW(h, m, w, l);
}
static VKAPI_ATTR VkBool32 VKAPI_CALL message(VkDebugUtilsMessageSeverityFlagBitsEXT, VkDebugUtilsMessageTypeFlagsEXT, const VkDebugUtilsMessengerCallbackDataEXT* d, void*) { g_defauts++; fprintf(stderr, "[validation] %s\n", d->pMessage); return VK_FALSE; }

static bool memoire(MxrRendu* r, VkMemoryRequirements q, VkMemoryPropertyFlags voulu, VkMemoryPropertyFlags minimum, VkDeviceMemory* m, bool adresse = false) {
  VkMemoryAllocateFlagsInfo fl{ VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_FLAGS_INFO, nullptr, VK_MEMORY_ALLOCATE_DEVICE_ADDRESS_BIT, 0 };
  for (VkMemoryPropertyFlags f : { voulu, minimum }) for (uint32_t i = 0; i < r->mem.memoryTypeCount; i++) if ((q.memoryTypeBits >> i & 1) && (r->mem.memoryTypes[i].propertyFlags & f) == f) {
    VkMemoryAllocateInfo a{ VK_STRUCTURE_TYPE_MEMORY_ALLOCATE_INFO, adresse ? &fl : nullptr, q.size, i };
    if (vkAllocateMemory(r->d, &a, nullptr, m) == VK_SUCCESS) return true;
  }
  return echec("plus de mémoire graphique (%llu Mo demandés)", (unsigned long long)(q.size >> 20));
}
static const VkMemoryPropertyFlags LOCALE = VK_MEMORY_PROPERTY_DEVICE_LOCAL_BIT, VISIBLE = VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT | VK_MEMORY_PROPERTY_HOST_COHERENT_BIT;
static bool tampon(MxrRendu* r, Tampon* t, VkDeviceSize taille, VkBufferUsageFlags usage, VkMemoryPropertyFlags voulu, VkMemoryPropertyFlags minimum) {
  VkBufferCreateInfo b{ VK_STRUCTURE_TYPE_BUFFER_CREATE_INFO }; b.size = taille; b.usage = usage | (r->rt ? VK_BUFFER_USAGE_SHADER_DEVICE_ADDRESS_BIT : 0); VK(vkCreateBuffer(r->d, &b, nullptr, &t->b)); t->taille = taille;
  VkMemoryRequirements q; vkGetBufferMemoryRequirements(r->d, t->b, &q); if (!memoire(r, q, voulu, minimum, &t->m, r->rt)) return false;
  VK(vkBindBufferMemory(r->d, t->b, t->m, 0)); if (minimum & VK_MEMORY_PROPERTY_HOST_VISIBLE_BIT) VK(vkMapMemory(r->d, t->m, 0, VK_WHOLE_SIZE, 0, &t->p)); return true;
}
static void libere(MxrRendu* r, Tampon* t) { if (t->b) vkDestroyBuffer(r->d, t->b, nullptr); if (t->m) vkFreeMemory(r->d, t->m, nullptr); *t = {}; }
static void libere(MxrRendu* r, Structure* s) { if (s->a) vkDestroyAccelerationStructureKHR(r->d, s->a, nullptr); libere(r, &s->t); *s = {}; }
static void libere(MxrRendu* r, Image* t) { if (t->v) vkDestroyImageView(r->d, t->v, nullptr); if (t->i) vkDestroyImage(r->d, t->i, nullptr); if (t->m) vkFreeMemory(r->d, t->m, nullptr); *t = {}; }
static bool vue_image(MxrRendu* r, VkImage i, VkFormat f, VkImageAspectFlags a, VkImageView* v, uint32_t niveaux = 1) { VkImageViewCreateInfo c{ VK_STRUCTURE_TYPE_IMAGE_VIEW_CREATE_INFO }; c.image = i; c.viewType = VK_IMAGE_VIEW_TYPE_2D; c.format = f; c.subresourceRange = { a, 0, niveaux, 0, 1 }; VK(vkCreateImageView(r->d, &c, nullptr, v)); return true; }
static bool image(MxrRendu* r, Image* t, VkFormat f, uint32_t l, uint32_t h, VkImageUsageFlags u, VkImageAspectFlags a, uint32_t niveaux = 1) {
  VkImageCreateInfo c{ VK_STRUCTURE_TYPE_IMAGE_CREATE_INFO }; c.imageType = VK_IMAGE_TYPE_2D; c.format = f; c.extent = { l, h, 1 }; c.mipLevels = niveaux; c.arrayLayers = 1; c.samples = VK_SAMPLE_COUNT_1_BIT; c.usage = u; VK(vkCreateImage(r->d, &c, nullptr, &t->i));
  VkMemoryRequirements q; vkGetImageMemoryRequirements(r->d, t->i, &q); if (!memoire(r, q, LOCALE, LOCALE, &t->m)) return false; VK(vkBindImageMemory(r->d, t->i, t->m, 0)); return vue_image(r, t->i, f, a, &t->v, niveaux);
}
static void barriere(VkCommandBuffer cmd, VkImage i, VkImageAspectFlags a, VkImageLayout de, VkImageLayout vers, VkPipelineStageFlags2 e0, VkAccessFlags2 a0, VkPipelineStageFlags2 e1, VkAccessFlags2 a1) {
  VkImageMemoryBarrier2 b{ VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER_2, nullptr, e0, a0, e1, a1, de, vers, VK_QUEUE_FAMILY_IGNORED, VK_QUEUE_FAMILY_IGNORED, i, { a, 0, 1, 0, 1 } };
  VkDependencyInfo d{ VK_STRUCTURE_TYPE_DEPENDENCY_INFO }; d.imageMemoryBarrierCount = 1; d.pImageMemoryBarriers = &b; vkCmdPipelineBarrier2(cmd, &d);
}

static bool ouvrir_vulkan(MxrRendu* r) {
  r->dll = LoadLibraryW(L"vulkan-1.dll"); if (!r->dll) return echec("vulkan-1.dll absent : le pilote de la carte graphique ne propose pas Vulkan");
  vkGetInstanceProcAddr = (PFN_vkGetInstanceProcAddr)(void*)GetProcAddress(r->dll, "vkGetInstanceProcAddr");
#define X(f) f = (PFN_##f)vkGetInstanceProcAddr(nullptr, #f);
  FONCTIONS_GLOBALES(X)
#undef X
  VkApplicationInfo app{ VK_STRUCTURE_TYPE_APPLICATION_INFO }; app.pApplicationName = app.pEngineName = "MaxyEngine"; app.apiVersion = VK_API_VERSION_1_3;
  const char* ext[] = { VK_KHR_SURFACE_EXTENSION_NAME, VK_KHR_WIN32_SURFACE_EXTENSION_NAME, VK_EXT_DEBUG_UTILS_EXTENSION_NAME }; const char* couche[] = { "VK_LAYER_KHRONOS_validation" };
  VkInstanceCreateInfo ci{ VK_STRUCTURE_TYPE_INSTANCE_CREATE_INFO }; ci.pApplicationInfo = &app; ci.enabledExtensionCount = r->c.validation ? 3 : 2; ci.ppEnabledExtensionNames = ext; ci.enabledLayerCount = r->c.validation ? 1 : 0; ci.ppEnabledLayerNames = couche;
  VK(vkCreateInstance(&ci, nullptr, &r->instance));
#define X(f) f = (PFN_##f)vkGetInstanceProcAddr(r->instance, #f);
  FONCTIONS_INSTANCE(X)
#undef X
  if (r->c.validation) { VkDebugUtilsMessengerCreateInfoEXT m{ VK_STRUCTURE_TYPE_DEBUG_UTILS_MESSENGER_CREATE_INFO_EXT }; m.messageSeverity = VK_DEBUG_UTILS_MESSAGE_SEVERITY_WARNING_BIT_EXT | VK_DEBUG_UTILS_MESSAGE_SEVERITY_ERROR_BIT_EXT; m.messageType = VK_DEBUG_UTILS_MESSAGE_TYPE_VALIDATION_BIT_EXT; m.pfnUserCallback = message; VK(vkCreateDebugUtilsMessengerEXT(r->instance, &m, nullptr, &r->messager)); }
  VkWin32SurfaceCreateInfoKHR s{ VK_STRUCTURE_TYPE_WIN32_SURFACE_CREATE_INFO_KHR }; s.hinstance = GetModuleHandleW(nullptr); s.hwnd = r->fenetre; VK(vkCreateWin32SurfaceKHR(r->instance, &s, nullptr, &r->surface));

  uint32_t n = 0; vkEnumeratePhysicalDevices(r->instance, &n, nullptr); std::vector<VkPhysicalDevice> cartes(n); vkEnumeratePhysicalDevices(r->instance, &n, cartes.data());
  int meilleur = -1;
  for (auto c : cartes) {
    VkPhysicalDeviceProperties p; vkGetPhysicalDeviceProperties(c, &p); if (p.apiVersion < VK_API_VERSION_1_3) continue;
    VkPhysicalDeviceVulkan12Features f12{ VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_VULKAN_1_2_FEATURES }; VkPhysicalDeviceVulkan13Features f13{ VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_VULKAN_1_3_FEATURES, &f12 }; VkPhysicalDeviceFeatures2 f2{ VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_FEATURES_2, &f13 }; vkGetPhysicalDeviceFeatures2(c, &f2); if (!f13.dynamicRendering || !f13.synchronization2 || !f13.shaderDemoteToHelperInvocation) continue;
    if (!f12.descriptorIndexing || !f12.runtimeDescriptorArray || !f12.shaderSampledImageArrayNonUniformIndexing || !f12.descriptorBindingPartiallyBound || !f12.descriptorBindingSampledImageUpdateAfterBind) continue;
    uint32_t q = 0; vkGetPhysicalDeviceQueueFamilyProperties(c, &q, nullptr); std::vector<VkQueueFamilyProperties> fam(q); vkGetPhysicalDeviceQueueFamilyProperties(c, &q, fam.data());
    for (uint32_t i = 0; i < q; i++) { VkBool32 ok = VK_FALSE; vkGetPhysicalDeviceSurfaceSupportKHR(c, i, r->surface, &ok); if (!ok || !(fam[i].queueFlags & VK_QUEUE_GRAPHICS_BIT)) continue;
      int note = p.deviceType == VK_PHYSICAL_DEVICE_TYPE_DISCRETE_GPU ? 3 : p.deviceType == VK_PHYSICAL_DEVICE_TYPE_INTEGRATED_GPU ? 2 : 1; if (note > meilleur) { meilleur = note; r->carte = c; r->famille = i; r->prop = p; r->finesse = f2.features.samplerAnisotropy ? std::min(8.0f, p.limits.maxSamplerAnisotropy) : 0; } break; }
  }
  if (meilleur < 0) return echec("aucune carte graphique compatible Vulkan 1.3");
  vkGetPhysicalDeviceMemoryProperties(r->carte, &r->mem);
  if (r->c.eclairage) {      // rayons : seulement si la carte sait les lancer depuis un shader ordinaire
    uint32_t k = 0; vkEnumerateDeviceExtensionProperties(r->carte, nullptr, &k, nullptr); std::vector<VkExtensionProperties> e(k); vkEnumerateDeviceExtensionProperties(r->carte, nullptr, &k, e.data()); int vus = 0; for (auto& x : e) vus += !strcmp(x.extensionName, VK_KHR_RAY_QUERY_EXTENSION_NAME) || !strcmp(x.extensionName, VK_KHR_ACCELERATION_STRUCTURE_EXTENSION_NAME);
    // Le lissage relit une image de 32 bits entre ses pixels : toutes les cartes ne savent pas le faire
    VkFormatProperties lisible{}; vkGetPhysicalDeviceFormatProperties(r->carte, VK_FORMAT_R32G32B32A32_SFLOAT, &lisible); if (!(lisible.optimalTilingFeatures & VK_FORMAT_FEATURE_SAMPLED_IMAGE_FILTER_LINEAR_BIT)) vus = 0;
    if (vus == 2) { VkPhysicalDeviceAccelerationStructurePropertiesKHR pa{ VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_ACCELERATION_STRUCTURE_PROPERTIES_KHR }; VkPhysicalDeviceProperties2 p2{ VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_PROPERTIES_2, &pa }; vkGetPhysicalDeviceProperties2(r->carte, &p2); r->aligne = pa.minAccelerationStructureScratchOffsetAlignment; r->rt = true; }
  }
  float un = 1; VkDeviceQueueCreateInfo q{ VK_STRUCTURE_TYPE_DEVICE_QUEUE_CREATE_INFO }; q.queueFamilyIndex = r->famille; q.queueCount = 1; q.pQueuePriorities = &un;
  VkPhysicalDeviceVulkan13Features f13{ VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_VULKAN_1_3_FEATURES }; f13.dynamicRendering = f13.synchronization2 = f13.shaderDemoteToHelperInvocation = VK_TRUE;
  VkPhysicalDeviceFeatures2 f2{ VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_FEATURES_2, &f13 }; f2.features.depthClamp = VK_TRUE; f2.features.samplerAnisotropy = r->finesse > 0;
  VkPhysicalDeviceRayQueryFeaturesKHR fq{ VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_RAY_QUERY_FEATURES_KHR }; fq.rayQuery = VK_TRUE; VkPhysicalDeviceAccelerationStructureFeaturesKHR fa{ VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_ACCELERATION_STRUCTURE_FEATURES_KHR, &fq }; fa.accelerationStructure = VK_TRUE;
  VkPhysicalDeviceVulkan12Features f12{ VK_STRUCTURE_TYPE_PHYSICAL_DEVICE_VULKAN_1_2_FEATURES, r->rt ? &fa : nullptr }; f12.descriptorIndexing = f12.runtimeDescriptorArray = f12.shaderSampledImageArrayNonUniformIndexing = f12.descriptorBindingPartiallyBound = f12.descriptorBindingSampledImageUpdateAfterBind = VK_TRUE; f13.pNext = &f12; if (r->rt) { f12.bufferDeviceAddress = VK_TRUE; f2.features.independentBlend = f2.features.shaderStorageImageExtendedFormats = VK_TRUE; }
  const char* dext[] = { VK_KHR_SWAPCHAIN_EXTENSION_NAME, VK_KHR_ACCELERATION_STRUCTURE_EXTENSION_NAME, VK_KHR_RAY_QUERY_EXTENSION_NAME, VK_KHR_DEFERRED_HOST_OPERATIONS_EXTENSION_NAME }; VkDeviceCreateInfo d{ VK_STRUCTURE_TYPE_DEVICE_CREATE_INFO, &f2 }; d.queueCreateInfoCount = 1; d.pQueueCreateInfos = &q; d.enabledExtensionCount = r->rt ? 4 : 1; d.ppEnabledExtensionNames = dext;
  VK(vkCreateDevice(r->carte, &d, nullptr, &r->d));
#define X(f) f = (PFN_##f)vkGetDeviceProcAddr(r->d, #f);
  FONCTIONS_APPAREIL(X)
  if (r->rt) { FONCTIONS_RAYONS(X) }
#undef X
  vkGetDeviceQueue(r->d, r->famille, 0, &r->file); return true;
}
static bool ouvrir_chaine(MxrRendu* r) {
  VkSurfaceCapabilitiesKHR cap; VK(vkGetPhysicalDeviceSurfaceCapabilitiesKHR(r->carte, r->surface, &cap)); r->taille = cap.currentExtent;
  uint32_t n = 0; vkGetPhysicalDeviceSurfaceFormatsKHR(r->carte, r->surface, &n, nullptr); std::vector<VkSurfaceFormatKHR> f(n); vkGetPhysicalDeviceSurfaceFormatsKHR(r->carte, r->surface, &n, f.data());
  VkSurfaceFormatKHR choix = f[0]; for (auto& x : f) if (x.format == VK_FORMAT_B8G8R8A8_UNORM && x.colorSpace == VK_COLOR_SPACE_SRGB_NONLINEAR_KHR) choix = x; r->format = choix.format;
  vkGetPhysicalDeviceSurfacePresentModesKHR(r->carte, r->surface, &n, nullptr); std::vector<VkPresentModeKHR> m(n); vkGetPhysicalDeviceSurfacePresentModesKHR(r->carte, r->surface, &n, m.data());
  VkPresentModeKHR mode = VK_PRESENT_MODE_FIFO_KHR; if (!r->c.synchro) for (auto x : m) { if (x == VK_PRESENT_MODE_IMMEDIATE_KHR) { mode = x; break; } if (x == VK_PRESENT_MODE_MAILBOX_KHR) mode = x; }
  VkSwapchainCreateInfoKHR c{ VK_STRUCTURE_TYPE_SWAPCHAIN_CREATE_INFO_KHR }; c.surface = r->surface; c.minImageCount = cap.minImageCount + 1; if (cap.maxImageCount && c.minImageCount > cap.maxImageCount) c.minImageCount = cap.maxImageCount;
  c.imageFormat = choix.format; c.imageColorSpace = choix.colorSpace; c.imageExtent = r->taille; c.imageArrayLayers = 1; c.imageUsage = VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT; c.preTransform = cap.currentTransform; c.compositeAlpha = VK_COMPOSITE_ALPHA_OPAQUE_BIT_KHR; c.presentMode = mode; c.clipped = VK_TRUE;
  VK(vkCreateSwapchainKHR(r->d, &c, nullptr, &r->chaine));
  vkGetSwapchainImagesKHR(r->d, r->chaine, &n, nullptr); r->images.resize(n); vkGetSwapchainImagesKHR(r->d, r->chaine, &n, r->images.data()); r->vues.resize(n); r->dessinees.resize(n);
  for (uint32_t i = 0; i < n; i++) { if (!vue_image(r, r->images[i], r->format, VK_IMAGE_ASPECT_COLOR_BIT, &r->vues[i])) return false; VkSemaphoreCreateInfo s{ VK_STRUCTURE_TYPE_SEMAPHORE_CREATE_INFO }; VK(vkCreateSemaphore(r->d, &s, nullptr, &r->dessinees[i])); }
  return image(r, &r->lumiere, VK_FORMAT_R16G16B16A16_SFLOAT, r->taille.width, r->taille.height, VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT | VK_IMAGE_USAGE_SAMPLED_BIT | (r->rt ? VK_IMAGE_USAGE_STORAGE_BIT : 0), VK_IMAGE_ASPECT_COLOR_BIT)
    && image(r, &r->profondeur, VK_FORMAT_D32_SFLOAT, r->taille.width, r->taille.height, VK_IMAGE_USAGE_DEPTH_STENCIL_ATTACHMENT_BIT, VK_IMAGE_ASPECT_DEPTH_BIT)
    && image(r, &r->ombre, VK_FORMAT_D32_SFLOAT, r->c.ombre_taille, r->c.ombre_taille, VK_IMAGE_USAGE_DEPTH_STENCIL_ATTACHMENT_BIT | VK_IMAGE_USAGE_SAMPLED_BIT, VK_IMAGE_ASPECT_DEPTH_BIT);
}
static bool module(MxrRendu* r, const uint32_t* code, size_t octets, VkShaderModule* m) { VkShaderModuleCreateInfo c{ VK_STRUCTURE_TYPE_SHADER_MODULE_CREATE_INFO }; c.codeSize = octets; c.pCode = code; VK(vkCreateShaderModule(r->d, &c, nullptr, m)); return true; }
struct Recette { const uint32_t* vs; size_t nvs; const uint32_t* fs; size_t nfs; bool sommets, normales; VkFormat couleur, profondeur; VkCompareOp test; bool ecrit, serre, rt = false, masque = false; };
static bool pipeline(MxrRendu* r, const Recette& k, VkPipeline* p) {
  VkShaderModule v = VK_NULL_HANDLE, f = VK_NULL_HANDLE; if (!module(r, k.vs, k.nvs, &v)) return false; if (k.fs && !module(r, k.fs, k.nfs, &f)) return false;
  VkPipelineShaderStageCreateInfo e[2]{}; e[0] = { VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, nullptr, 0, VK_SHADER_STAGE_VERTEX_BIT, v, "main", nullptr }; e[1] = { VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, nullptr, 0, VK_SHADER_STAGE_FRAGMENT_BIT, f, "main", nullptr }; VkBool32 troue = k.masque; VkSpecializationMapEntry se{ 0, 0, 4 }; VkSpecializationInfo si{ 1, &se, 4, &troue }; if (k.sommets && k.normales) e[1].pSpecializationInfo = &si;
  VkVertexInputBindingDescription b{ 0, sizeof(MxrSommet), VK_VERTEX_INPUT_RATE_VERTEX }; VkVertexInputAttributeDescription a[3] = { { 0, 0, VK_FORMAT_R32G32B32_SFLOAT, 0 }, { 2, 0, VK_FORMAT_R32G32_SFLOAT, 24 }, { 1, 0, VK_FORMAT_R32G32B32_SFLOAT, 12 } };
  VkPipelineVertexInputStateCreateInfo vi{ VK_STRUCTURE_TYPE_PIPELINE_VERTEX_INPUT_STATE_CREATE_INFO }; if (k.sommets) { vi.vertexBindingDescriptionCount = 1; vi.pVertexBindingDescriptions = &b; vi.vertexAttributeDescriptionCount = k.normales ? 3 : k.masque ? 2 : 1; vi.pVertexAttributeDescriptions = a; }
  VkPipelineInputAssemblyStateCreateInfo ia{ VK_STRUCTURE_TYPE_PIPELINE_INPUT_ASSEMBLY_STATE_CREATE_INFO }; ia.topology = VK_PRIMITIVE_TOPOLOGY_TRIANGLE_LIST;
  VkPipelineViewportStateCreateInfo vp{ VK_STRUCTURE_TYPE_PIPELINE_VIEWPORT_STATE_CREATE_INFO }; vp.viewportCount = vp.scissorCount = 1;
  VkPipelineRasterizationStateCreateInfo rs{ VK_STRUCTURE_TYPE_PIPELINE_RASTERIZATION_STATE_CREATE_INFO }; rs.cullMode = k.sommets ? VK_CULL_MODE_BACK_BIT : VK_CULL_MODE_NONE; rs.frontFace = VK_FRONT_FACE_COUNTER_CLOCKWISE; rs.lineWidth = 1; rs.depthClampEnable = k.serre; if (k.serre) { rs.depthBiasEnable = VK_TRUE; rs.depthBiasSlopeFactor = 1.5f; }
  VkPipelineMultisampleStateCreateInfo ms{ VK_STRUCTURE_TYPE_PIPELINE_MULTISAMPLE_STATE_CREATE_INFO }; ms.rasterizationSamples = VK_SAMPLE_COUNT_1_BIT;
  VkPipelineDepthStencilStateCreateInfo ds{ VK_STRUCTURE_TYPE_PIPELINE_DEPTH_STENCIL_STATE_CREATE_INFO }; ds.depthTestEnable = k.profondeur != VK_FORMAT_UNDEFINED; ds.depthWriteEnable = k.ecrit; ds.depthCompareOp = k.test;
  VkPipelineColorBlendAttachmentState ca[4]{}; for (int i = 0; i < 4; i++) ca[i].colorWriteMask = (i && !k.sommets) || !k.fs ? 0 : 15; const VkFormat f4[4] = { k.couleur, VK_FORMAT_R32G32B32A32_SFLOAT, VK_FORMAT_R16G16B16A16_SFLOAT, VK_FORMAT_R8G8B8A8_UNORM }; VkPipelineColorBlendStateCreateInfo cb{ VK_STRUCTURE_TYPE_PIPELINE_COLOR_BLEND_STATE_CREATE_INFO }; cb.attachmentCount = k.rt ? 4 : k.couleur != VK_FORMAT_UNDEFINED; cb.pAttachments = ca;
  VkDynamicState dy[] = { VK_DYNAMIC_STATE_VIEWPORT, VK_DYNAMIC_STATE_SCISSOR, VK_DYNAMIC_STATE_CULL_MODE }; VkPipelineDynamicStateCreateInfo dn{ VK_STRUCTURE_TYPE_PIPELINE_DYNAMIC_STATE_CREATE_INFO }; dn.dynamicStateCount = k.sommets ? 3 : 2; dn.pDynamicStates = dy;
  VkPipelineRenderingCreateInfo rd{ VK_STRUCTURE_TYPE_PIPELINE_RENDERING_CREATE_INFO }; rd.colorAttachmentCount = cb.attachmentCount; rd.pColorAttachmentFormats = f4; rd.depthAttachmentFormat = k.profondeur;
  VkGraphicsPipelineCreateInfo c{ VK_STRUCTURE_TYPE_GRAPHICS_PIPELINE_CREATE_INFO, &rd }; c.stageCount = k.fs ? 2 : 1; c.pStages = e; c.pVertexInputState = &vi; c.pInputAssemblyState = &ia; c.pViewportState = &vp; c.pRasterizationState = &rs; c.pMultisampleState = &ms; c.pDepthStencilState = &ds; c.pColorBlendState = &cb; c.pDynamicState = &dn; c.layout = r->plan;
  VkResult ok = vkCreateGraphicsPipelines(r->d, VK_NULL_HANDLE, 1, &c, nullptr, p); vkDestroyShaderModule(r->d, v, nullptr); if (f) vkDestroyShaderModule(r->d, f, nullptr);
  return ok == VK_SUCCESS || echec("pipeline refusé : erreur Vulkan %d", (int)ok);
}

// ---------- Éclairage par rayons ----------
static VkDeviceAddress adresse(MxrRendu* r, VkBuffer b) { VkBufferDeviceAddressInfo i{ VK_STRUCTURE_TYPE_BUFFER_DEVICE_ADDRESS_INFO, nullptr, b }; return vkGetBufferDeviceAddress(r->d, &i); }
struct Batir { VkAccelerationStructureGeometryKHR g{ VK_STRUCTURE_TYPE_ACCELERATION_STRUCTURE_GEOMETRY_KHR }; VkAccelerationStructureBuildGeometryInfoKHR i{ VK_STRUCTURE_TYPE_ACCELERATION_STRUCTURE_BUILD_GEOMETRY_INFO_KHR }; };
static bool creer_as(MxrRendu* r, Batir& b, uint32_t n, Structure* s, Tampon* brouillon) {
  b.i.geometryCount = 1; b.i.pGeometries = &b.g; VkAccelerationStructureBuildSizesInfoKHR t{ VK_STRUCTURE_TYPE_ACCELERATION_STRUCTURE_BUILD_SIZES_INFO_KHR }; vkGetAccelerationStructureBuildSizesKHR(r->d, VK_ACCELERATION_STRUCTURE_BUILD_TYPE_DEVICE_KHR, &b.i, &n, &t);
  if (!tampon(r, &s->t, t.accelerationStructureSize, VK_BUFFER_USAGE_ACCELERATION_STRUCTURE_STORAGE_BIT_KHR, LOCALE, LOCALE) || !tampon(r, brouillon, t.buildScratchSize + r->aligne, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT, LOCALE, LOCALE)) return false;
  VkAccelerationStructureCreateInfoKHR c{ VK_STRUCTURE_TYPE_ACCELERATION_STRUCTURE_CREATE_INFO_KHR }; c.buffer = s->t.b; c.size = t.accelerationStructureSize; c.type = b.i.type; VK(vkCreateAccelerationStructureKHR(r->d, &c, nullptr, &s->a));
  VkAccelerationStructureDeviceAddressInfoKHR d{ VK_STRUCTURE_TYPE_ACCELERATION_STRUCTURE_DEVICE_ADDRESS_INFO_KHR, nullptr, s->a }; s->adresse = vkGetAccelerationStructureDeviceAddressKHR(r->d, &d); return true;
}
static void batir(MxrRendu* r, VkCommandBuffer cmd, Batir& b, uint32_t n, const Structure& s, const Tampon& brouillon) {
  VkDeviceAddress a = adresse(r, brouillon.b); b.i.scratchData.deviceAddress = (a + r->aligne - 1) / r->aligne * r->aligne; b.i.geometryCount = 1; b.i.pGeometries = &b.g; b.i.dstAccelerationStructure = s.a;
  VkAccelerationStructureBuildRangeInfoKHR p{ n, 0, 0, 0 }; const VkAccelerationStructureBuildRangeInfoKHR* q = &p; vkCmdBuildAccelerationStructuresKHR(cmd, 1, &b.i, &q);
}
static Batir du_maillage(MxrRendu* r, const Maillage& m, uint32_t n_sommets) {
  Batir b; b.i.type = VK_ACCELERATION_STRUCTURE_TYPE_BOTTOM_LEVEL_KHR; b.i.flags = VK_BUILD_ACCELERATION_STRUCTURE_PREFER_FAST_TRACE_BIT_KHR; b.g.geometryType = VK_GEOMETRY_TYPE_TRIANGLES_KHR; b.g.flags = m.options & MXR_MASQUE ? 0 : VK_GEOMETRY_OPAQUE_BIT_KHR;
  auto& t = b.g.geometry.triangles; t = { VK_STRUCTURE_TYPE_ACCELERATION_STRUCTURE_GEOMETRY_TRIANGLES_DATA_KHR }; t.vertexFormat = VK_FORMAT_R32G32B32_SFLOAT; t.vertexStride = sizeof(MxrSommet); t.maxVertex = n_sommets - 1; t.indexType = VK_INDEX_TYPE_UINT32;
  t.vertexData.deviceAddress = adresse(r, r->sommets.b) + (VkDeviceSize)m.base * sizeof(MxrSommet); t.indexData.deviceAddress = adresse(r, r->indices.b) + (VkDeviceSize)m.premier_indice * 4; return b;
}
static Batir du_monde(MxrRendu* r, const EnVol& f) {
  Batir b; b.i.type = VK_ACCELERATION_STRUCTURE_TYPE_TOP_LEVEL_KHR; b.i.flags = VK_BUILD_ACCELERATION_STRUCTURE_PREFER_FAST_BUILD_BIT_KHR; b.g.geometryType = VK_GEOMETRY_TYPE_INSTANCES_KHR;
  auto& t = b.g.geometry.instances; t = { VK_STRUCTURE_TYPE_ACCELERATION_STRUCTURE_GEOMETRY_INSTANCES_DATA_KHR }; t.data.deviceAddress = adresse(r, f.rayons.b); return b;
}
static bool commandes(MxrRendu* r, const std::function<void(VkCommandBuffer)>& quoi) {      // tout de suite, hors d'une image
  VK(vkDeviceWaitIdle(r->d)); auto& f = r->vol[r->n]; VK(vkResetCommandPool(r->d, f.pool, 0)); VkCommandBufferBeginInfo b{ VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO }; VK(vkBeginCommandBuffer(f.cmd, &b)); quoi(f.cmd); VK(vkEndCommandBuffer(f.cmd));
  VkCommandBufferSubmitInfo c{ VK_STRUCTURE_TYPE_COMMAND_BUFFER_SUBMIT_INFO }; c.commandBuffer = f.cmd; VkSubmitInfo2 s{ VK_STRUCTURE_TYPE_SUBMIT_INFO_2 }; s.commandBufferInfoCount = 1; s.pCommandBufferInfos = &c; VK(vkQueueSubmit2(r->file, 1, &s, VK_NULL_HANDLE)); VK(vkQueueWaitIdle(r->file)); return true;
}
static void tout_attend(VkCommandBuffer cmd) {
  VkMemoryBarrier2 m{ VK_STRUCTURE_TYPE_MEMORY_BARRIER_2 }; m.srcStageMask = m.dstStageMask = VK_PIPELINE_STAGE_2_ALL_COMMANDS_BIT; m.srcAccessMask = VK_ACCESS_2_MEMORY_WRITE_BIT; m.dstAccessMask = VK_ACCESS_2_MEMORY_READ_BIT | VK_ACCESS_2_MEMORY_WRITE_BIT;
  VkDependencyInfo d{ VK_STRUCTURE_TYPE_DEPENDENCY_INFO }; d.memoryBarrierCount = 1; d.pMemoryBarriers = &m; vkCmdPipelineBarrier2(cmd, &d);
}
struct Reglages { float avant[16], ici[16]; uint32_t image; int32_t pas, etape, memoire, bouge; };
static const VkFormat F_POSITION = VK_FORMAT_R32G32B32A32_SFLOAT, F_NORMALE = VK_FORMAT_R16G16B16A16_SFLOAT, F_MATIERE = VK_FORMAT_R8G8B8A8_UNORM;

static bool ouvrir_images_rayons(MxrRendu* r) {
  const VkImageUsageFlags S = VK_IMAGE_USAGE_STORAGE_BIT | VK_IMAGE_USAGE_TRANSFER_DST_BIT, A = S | VK_IMAGE_USAGE_COLOR_ATTACHMENT_BIT; const uint32_t w = r->taille.width, h = r->taille.height; const auto C = VK_IMAGE_ASPECT_COLOR_BIT; const VkFormat L = VK_FORMAT_R16G16B16A16_SFLOAT;
  for (int k = 0; k < 2; k++) if (!image(r, &r->position[k], F_POSITION, w, h, A, C) || !image(r, &r->normale[k], F_NORMALE, w, h, A, C) || !image(r, &r->indirect[k], F_POSITION, w, h, S, C) || !image(r, &r->moments[k], VK_FORMAT_R32G32_SFLOAT, w, h, S, C) || !image(r, &r->filtre[k], L, w, h, S, C) || !image(r, &r->reflet[k], F_POSITION, w, h, S, C) || !image(r, &r->finale[k], F_POSITION, w, h, S | VK_IMAGE_USAGE_SAMPLED_BIT, C)) return false;
  return image(r, &r->matiere, F_MATIERE, w, h, A, C) && image(r, &r->guide, VK_FORMAT_R32G32_UINT, w, h, S, C);
}
static bool vider_images_rayons(MxrRendu* r) {
  return commandes(r, [&](VkCommandBuffer cmd) { VkClearColorValue noir{}; VkImageSubresourceRange z{ VK_IMAGE_ASPECT_COLOR_BIT, 0, 1, 0, 1 };
    for (auto* i : { &r->position[0], &r->position[1], &r->normale[0], &r->normale[1], &r->indirect[0], &r->indirect[1], &r->moments[0], &r->moments[1], &r->filtre[0], &r->filtre[1], &r->matiere, &r->reflet[0], &r->reflet[1], &r->finale[0], &r->finale[1], &r->guide }) {
      barriere(cmd, i->i, VK_IMAGE_ASPECT_COLOR_BIT, VK_IMAGE_LAYOUT_UNDEFINED, VK_IMAGE_LAYOUT_GENERAL, VK_PIPELINE_STAGE_2_NONE, 0, VK_PIPELINE_STAGE_2_ALL_COMMANDS_BIT, VK_ACCESS_2_MEMORY_WRITE_BIT); vkCmdClearColorImage(cmd, i->i, VK_IMAGE_LAYOUT_GENERAL, &noir, 1, &z); } tout_attend(cmd); });
}
static bool calcul(MxrRendu* r, const uint32_t* code, size_t octets, VkPipeline* p) {
  VkShaderModule m; if (!module(r, code, octets, &m)) return false; VkComputePipelineCreateInfo c{ VK_STRUCTURE_TYPE_COMPUTE_PIPELINE_CREATE_INFO }; c.stage = { VK_STRUCTURE_TYPE_PIPELINE_SHADER_STAGE_CREATE_INFO, nullptr, 0, VK_SHADER_STAGE_COMPUTE_BIT, m, "main", nullptr }; c.layout = r->plan;
  VkResult ok = vkCreateComputePipelines(r->d, VK_NULL_HANDLE, 1, &c, nullptr, p); vkDestroyShaderModule(r->d, m, nullptr); return ok == VK_SUCCESS || echec("calcul refusé : erreur Vulkan %d", (int)ok);
}
static void lots(MxrRendu* r, EnVol& f, const MxrLot* l, uint32_t n, uint32_t passe, VkPipeline plein, VkPipeline troue);
static void image_rayons(MxrRendu* r, EnVol& f, const MxrVue* vue, const MxrLot* l, uint32_t n, uint32_t n_objets) {
  VkCommandBuffer cmd = f.cmd; const auto C = VK_IMAGE_ASPECT_COLOR_BIT, P = VK_IMAGE_ASPECT_DEPTH_BIT; const auto G = VK_IMAGE_LAYOUT_GENERAL, CO = VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL, PR = VK_IMAGE_LAYOUT_DEPTH_ATTACHMENT_OPTIMAL, U = VK_IMAGE_LAYOUT_UNDEFINED; const uint32_t w = r->taille.width, h = r->taille.height;
  const VkPipelineStageFlags2 TOUT = VK_PIPELINE_STAGE_2_ALL_COMMANDS_BIT; const VkAccessFlags2 E = VK_ACCESS_2_MEMORY_WRITE_BIT, LE = E | VK_ACCESS_2_MEMORY_READ_BIT;
  tout_attend(cmd); Batir b = du_monde(r, f); batir(r, cmd, b, n_objets, f.monde, f.brouillon); tout_attend(cmd); auto marque = [&](uint32_t k) { vkCmdWriteTimestamp2(cmd, VK_PIPELINE_STAGE_2_ALL_COMMANDS_BIT, f.temps, k); }; marque(3);
  barriere(cmd, r->lumiere.i, C, U, CO, TOUT, E, TOUT, LE); barriere(cmd, r->profondeur.i, P, U, PR, TOUT, E, TOUT, LE);
  VkRenderingAttachmentInfo a[4]; const VkImageView v[4] = { r->lumiere.v, r->position[r->n].v, r->normale[r->n].v, r->matiere.v };
  for (int k = 0; k < 4; k++) { a[k] = { VK_STRUCTURE_TYPE_RENDERING_ATTACHMENT_INFO }; a[k].imageView = v[k]; a[k].imageLayout = k ? G : CO; a[k].loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR; a[k].storeOp = VK_ATTACHMENT_STORE_OP_STORE; }
  VkRenderingAttachmentInfo d{ VK_STRUCTURE_TYPE_RENDERING_ATTACHMENT_INFO }; d.imageView = r->profondeur.v; d.imageLayout = PR; d.loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR; d.storeOp = VK_ATTACHMENT_STORE_OP_DONT_CARE;
  VkRenderingInfo i{ VK_STRUCTURE_TYPE_RENDERING_INFO }; i.renderArea.extent = { w, h }; i.layerCount = 1; i.colorAttachmentCount = 4; i.pColorAttachments = a; i.pDepthAttachment = &d; vkCmdBeginRendering(cmd, &i);
  VkViewport vp{ 0, 0, (float)w, (float)h, 0, 1 }; VkRect2D s{ { 0, 0 }, { w, h } }; vkCmdSetViewport(cmd, 0, 1, &vp); vkCmdSetScissor(cmd, 0, 1, &s);
  // La profondeur d'abord : une surface cachée ne lancera aucun rayon. Inutile si les triangles coûtent plus cher que les pixels.
  uint64_t t = 0; for (uint32_t k = 0; k < n; k++) if (l[k].passe == 0) t += (uint64_t)r->maillages[l[k].maillage].n_indices / 3 * l[k].nombre; if (t < (uint64_t)w * h) lots(r, f, l, n, 0, r->p_avant, VK_NULL_HANDLE);
  lots(r, f, l, n, 0, r->p_objet_rt, r->p_objet_rt_masque); vkCmdBindPipeline(cmd, VK_PIPELINE_BIND_POINT_GRAPHICS, r->p_ciel_rt); vkCmdDraw(cmd, 3, 1, 0, 0); vkCmdEndRendering(cmd);
  barriere(cmd, r->lumiere.i, C, CO, G, TOUT, E, TOUT, LE); tout_attend(cmd); vkCmdWriteTimestamp2(cmd, VK_PIPELINE_STAGE_2_ALL_COMMANDS_BIT, f.temps, 1);
  Reglages g{}; memcpy(g.avant, r->avant, sizeof g.avant); memcpy(g.ici, vue->vue_projection, sizeof g.ici); g.bouge = memcmp(g.avant, g.ici, sizeof g.ici) != 0; g.image = r->compte++; g.memoire = 256; const VkDescriptorSet jj[2] = { f.jeu, r->jeu2 }; vkCmdBindDescriptorSets(cmd, VK_PIPELINE_BIND_POINT_COMPUTE, r->plan, 0, 2, jj, 0, nullptr);
  auto passe = [&](VkPipeline p) { vkCmdBindPipeline(cmd, VK_PIPELINE_BIND_POINT_COMPUTE, p); vkCmdPushConstants(cmd, r->plan, VK_SHADER_STAGE_COMPUTE_BIT, 0, sizeof g, &g); vkCmdDispatch(cmd, (w + 7) / 8, (h + 7) / 8, 1); tout_attend(cmd); };
  passe(r->c_indirect); marque(4); for (g.etape = 0; g.etape < 5; g.etape++) { g.pas = 1 << g.etape; passe(r->c_filtre); } marque(5); passe(r->c_compose); marque(6); passe(r->c_lisse); marque(7);
  barriere(cmd, r->lumiere.i, C, G, VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL, TOUT, E, TOUT, LE); memcpy(r->avant, vue->vue_projection, sizeof r->avant);
}
// ---------- Matières et images ----------
static void range_image(MxrRendu* r, uint32_t liaison, uint32_t numero, VkImageView v, VkSampler s) {
  VkDescriptorImageInfo i{ s, v, VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL }; VkWriteDescriptorSet w{ VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET }; w.dstSet = r->jeu2; w.dstBinding = liaison; w.dstArrayElement = numero; w.descriptorCount = 1; w.descriptorType = VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER; w.pImageInfo = &i; vkUpdateDescriptorSets(r->d, 1, &w, 0, nullptr);
}
/// Envoie une image à la carte et fabrique ses versions réduites, chacune à partir de la précédente.
static bool envoyer_image(MxrRendu* r, Image* t, VkFormat f, uint32_t l, uint32_t h, const void* pixels, VkDeviceSize octets) {
  VkFormatProperties fp; vkGetPhysicalDeviceFormatProperties(r->carte, f, &fp); const VkFormatFeatureFlags faut = VK_FORMAT_FEATURE_BLIT_SRC_BIT | VK_FORMAT_FEATURE_BLIT_DST_BIT | VK_FORMAT_FEATURE_SAMPLED_IMAGE_FILTER_LINEAR_BIT;
  uint32_t n = 1; if ((fp.optimalTilingFeatures & faut) == faut) while ((std::max(l, h) >> n) > 0) n++;
  const auto C = VK_IMAGE_ASPECT_COLOR_BIT; const auto DST = VK_IMAGE_LAYOUT_TRANSFER_DST_OPTIMAL, SRC = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL, LU = VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL; Tampon p;
  auto faire = [&]() -> bool {
    if (l > r->prop.limits.maxImageDimension2D || h > r->prop.limits.maxImageDimension2D) return echec("image trop grande pour la carte : %u x %u", l, h);
    if (!image(r, t, f, l, h, VK_IMAGE_USAGE_SAMPLED_BIT | VK_IMAGE_USAGE_TRANSFER_DST_BIT | VK_IMAGE_USAGE_TRANSFER_SRC_BIT, C, n) || !tampon(r, &p, octets, VK_BUFFER_USAGE_TRANSFER_SRC_BIT, VISIBLE, VISIBLE)) return false; memcpy(p.p, pixels, octets);
    return commandes(r, [&](VkCommandBuffer cmd) {
      auto change = [&](uint32_t de, uint32_t nb, VkImageLayout a, VkImageLayout b) { VkImageMemoryBarrier2 m{ VK_STRUCTURE_TYPE_IMAGE_MEMORY_BARRIER_2, nullptr, VK_PIPELINE_STAGE_2_ALL_COMMANDS_BIT, VK_ACCESS_2_MEMORY_WRITE_BIT, VK_PIPELINE_STAGE_2_ALL_COMMANDS_BIT, VK_ACCESS_2_MEMORY_READ_BIT | VK_ACCESS_2_MEMORY_WRITE_BIT, a, b, VK_QUEUE_FAMILY_IGNORED, VK_QUEUE_FAMILY_IGNORED, t->i, { C, de, nb, 0, 1 } }; VkDependencyInfo d{ VK_STRUCTURE_TYPE_DEPENDENCY_INFO }; d.imageMemoryBarrierCount = 1; d.pImageMemoryBarriers = &m; vkCmdPipelineBarrier2(cmd, &d); };
      change(0, n, VK_IMAGE_LAYOUT_UNDEFINED, DST); VkBufferImageCopy c{}; c.imageSubresource = { C, 0, 0, 1 }; c.imageExtent = { l, h, 1 }; vkCmdCopyBufferToImage(cmd, p.b, t->i, DST, 1, &c);
      for (uint32_t i = 1; i < n; i++) { change(i - 1, 1, DST, SRC); auto cote = [&](uint32_t x, uint32_t k) { return (int32_t)std::max(1u, x >> k); }; VkImageBlit b{}; b.srcSubresource = { C, i - 1, 0, 1 }; b.dstSubresource = { C, i, 0, 1 }; b.srcOffsets[1] = { cote(l, i - 1), cote(h, i - 1), 1 }; b.dstOffsets[1] = { cote(l, i), cote(h, i), 1 }; vkCmdBlitImage(cmd, t->i, SRC, t->i, DST, 1, &b, VK_FILTER_LINEAR); }
      if (n > 1) change(0, n - 1, SRC, LU); change(n - 1, 1, DST, LU); });
  };
  bool ok = faire(); libere(r, &p); if (!ok) libere(r, t); return ok;
}
static bool ouvrir_matieres(MxrRendu* r) {
  const VkShaderStageFlags S = VK_SHADER_STAGE_FRAGMENT_BIT | VK_SHADER_STAGE_COMPUTE_BIT; const VkDescriptorSetLayoutBinding b[3] = { { 0, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 1, S, nullptr }, { 1, VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, 1, S, nullptr }, { 2, VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, MAX_TEXTURES, S, nullptr } };
  const VkDescriptorBindingFlags o = VK_DESCRIPTOR_BINDING_PARTIALLY_BOUND_BIT | VK_DESCRIPTOR_BINDING_UPDATE_AFTER_BIND_BIT, oo[3] = { 0, o, o }; VkDescriptorSetLayoutBindingFlagsCreateInfo bf{ VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_BINDING_FLAGS_CREATE_INFO, nullptr, 3, oo };
  VkDescriptorSetLayoutCreateInfo l{ VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO, &bf, VK_DESCRIPTOR_SET_LAYOUT_CREATE_UPDATE_AFTER_BIND_POOL_BIT, 3, b }; VK(vkCreateDescriptorSetLayout(r->d, &l, nullptr, &r->disposition2));
  const VkDescriptorPoolSize ps[2] = { { VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 1 }, { VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, MAX_TEXTURES + 1 } }; VkDescriptorPoolCreateInfo dp{ VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO }; dp.flags = VK_DESCRIPTOR_POOL_CREATE_UPDATE_AFTER_BIND_BIT; dp.maxSets = 1; dp.poolSizeCount = 2; dp.pPoolSizes = ps; VK(vkCreateDescriptorPool(r->d, &dp, nullptr, &r->jeux2));
  VkDescriptorSetAllocateInfo da{ VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO, nullptr, r->jeux2, 1, &r->disposition2 }; VK(vkAllocateDescriptorSets(r->d, &da, &r->jeu2));
  if (!tampon(r, &r->matieres, MAX_MATIERES * sizeof(MxrMatiere), VK_BUFFER_USAGE_STORAGE_BUFFER_BIT, VISIBLE | LOCALE, VISIBLE)) return false; MxrMatiere unie{ -1, -1, -1, -1, -1, -1, 0, 0, { 0, 0, 0 }, 1, { 1, 0, 0, 1 }, { 0, 0 }, 1, 0 }; memcpy(r->matieres.p, &unie, sizeof unie);
  VkDescriptorBufferInfo bi{ r->matieres.b, 0, VK_WHOLE_SIZE }; VkWriteDescriptorSet w{ VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET }; w.dstSet = r->jeu2; w.descriptorCount = 1; w.descriptorType = VK_DESCRIPTOR_TYPE_STORAGE_BUFFER; w.pBufferInfo = &bi; vkUpdateDescriptorSets(r->d, 1, &w, 0, nullptr);
  VkSamplerCreateInfo s{ VK_STRUCTURE_TYPE_SAMPLER_CREATE_INFO }; s.magFilter = s.minFilter = VK_FILTER_LINEAR; s.mipmapMode = VK_SAMPLER_MIPMAP_MODE_LINEAR; s.maxLod = VK_LOD_CLAMP_NONE; s.addressModeV = s.addressModeW = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE; VK(vkCreateSampler(r->d, &s, nullptr, &r->s_photo));
  s.anisotropyEnable = r->finesse > 0; s.maxAnisotropy = std::max(1.0f, r->finesse); const VkSamplerAddressMode m[3] = { VK_SAMPLER_ADDRESS_MODE_REPEAT, VK_SAMPLER_ADDRESS_MODE_MIRRORED_REPEAT, VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE };
  for (int i = 0; i < 9; i++) { s.addressModeU = m[i % 3]; s.addressModeV = m[i / 3]; VK(vkCreateSampler(r->d, &s, nullptr, &r->repete[i])); } return true;
}
static uint16_t demi(float x) {      // nombre positif sur 16 bits, arrondi vers zéro
  uint32_t u; memcpy(&u, &x, 4); int e = (int)(u >> 23 & 255) - 112; if (!(x > 0) || e < -10) return 0; if (e > 30) return 0x7bff; uint32_t m = u & 0x7fffff; return (uint16_t)(e <= 0 ? (m | 0x800000) >> (14 - e) : (uint32_t)e << 10 | m >> 13);
}
static bool preparer(MxrRendu* r) {
  VkSamplerCreateInfo s{ VK_STRUCTURE_TYPE_SAMPLER_CREATE_INFO }; s.addressModeU = s.addressModeV = s.addressModeW = VK_SAMPLER_ADDRESS_MODE_CLAMP_TO_EDGE; VK(vkCreateSampler(r->d, &s, nullptr, &r->lisse));
  s.magFilter = s.minFilter = VK_FILTER_LINEAR; s.compareEnable = VK_TRUE; s.compareOp = VK_COMPARE_OP_LESS_OR_EQUAL; VK(vkCreateSampler(r->d, &s, nullptr, &r->compare));
  const VkShaderStageFlags VF = VK_SHADER_STAGE_VERTEX_BIT | VK_SHADER_STAGE_FRAGMENT_BIT | VK_SHADER_STAGE_COMPUTE_BIT; const uint32_t NB = r->rt ? 27 : 6;
  VkDescriptorSetLayoutBinding b[27] = { { 0, VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER, 1, VF, nullptr }, { 1, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 1, VF, nullptr }, { 2, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 1, VF, nullptr }, { 3, VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, 1, VF, nullptr }, { 4, VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, 1, VF, nullptr } };
  VkDescriptorSetLayoutCreateInfo l{ VK_STRUCTURE_TYPE_DESCRIPTOR_SET_LAYOUT_CREATE_INFO }; b[5] = { 5, VK_DESCRIPTOR_TYPE_ACCELERATION_STRUCTURE_KHR, 1, VF, nullptr }; for (uint32_t i = 6; i < 22; i++) b[i] = { i, i < 9 ? VK_DESCRIPTOR_TYPE_STORAGE_BUFFER : VK_DESCRIPTOR_TYPE_STORAGE_IMAGE, 1, i < 9 ? VF : (VkShaderStageFlags)VK_SHADER_STAGE_COMPUTE_BIT, nullptr }; for (uint32_t i = 23; i < 27; i++) b[i] = { i, i != 25 ? VK_DESCRIPTOR_TYPE_STORAGE_IMAGE : VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, 1, VK_SHADER_STAGE_COMPUTE_BIT, nullptr }; const uint32_t LAMPES = r->rt ? 22 : 5; b[LAMPES] = { 22, VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 1, VF, nullptr }; l.bindingCount = NB; l.pBindings = b; VK(vkCreateDescriptorSetLayout(r->d, &l, nullptr, &r->disposition));
  VkPipelineLayoutCreateInfo pl{ VK_STRUCTURE_TYPE_PIPELINE_LAYOUT_CREATE_INFO }; if (!ouvrir_matieres(r)) return false; const VkDescriptorSetLayout dd[2] = { r->disposition, r->disposition2 }; pl.setLayoutCount = 2; pl.pSetLayouts = dd; VkPushConstantRange pc{ VK_SHADER_STAGE_COMPUTE_BIT, 0, sizeof(Reglages) }; pl.pushConstantRangeCount = 1; pl.pPushConstantRanges = &pc; VK(vkCreatePipelineLayout(r->d, &pl, nullptr, &r->plan));
  VkDescriptorPoolSize ps[] = { { VK_DESCRIPTOR_TYPE_UNIFORM_BUFFER, MXR_IMAGES_EN_VOL }, { VK_DESCRIPTOR_TYPE_STORAGE_BUFFER, 6 * MXR_IMAGES_EN_VOL }, { VK_DESCRIPTOR_TYPE_COMBINED_IMAGE_SAMPLER, 3 * MXR_IMAGES_EN_VOL }, { VK_DESCRIPTOR_TYPE_STORAGE_IMAGE, 16 * MXR_IMAGES_EN_VOL }, { VK_DESCRIPTOR_TYPE_ACCELERATION_STRUCTURE_KHR, MXR_IMAGES_EN_VOL } };
  VkDescriptorPoolCreateInfo dp{ VK_STRUCTURE_TYPE_DESCRIPTOR_POOL_CREATE_INFO }; dp.maxSets = MXR_IMAGES_EN_VOL; dp.poolSizeCount = r->rt ? 5 : 3; dp.pPoolSizes = ps; VK(vkCreateDescriptorPool(r->d, &dp, nullptr, &r->jeux));
  const VkBufferUsageFlags GEO = r->rt ? VK_BUFFER_USAGE_STORAGE_BUFFER_BIT | VK_BUFFER_USAGE_ACCELERATION_STRUCTURE_BUILD_INPUT_READ_ONLY_BIT_KHR : 0;
  if (!tampon(r, &r->sommets, MAX_SOMMETS * sizeof(MxrSommet), GEO | VK_BUFFER_USAGE_VERTEX_BUFFER_BIT | VK_BUFFER_USAGE_TRANSFER_DST_BIT, LOCALE, LOCALE) || !tampon(r, &r->indices, MAX_INDICES * 4, GEO | VK_BUFFER_USAGE_INDEX_BUFFER_BIT | VK_BUFFER_USAGE_TRANSFER_DST_BIT, LOCALE, LOCALE)) return false;
  if (r->rt && (!ouvrir_images_rayons(r) || !tampon(r, &r->table, MAX_MAILLAGES * 16, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT, VISIBLE | LOCALE, VISIBLE))) return false;
  for (auto& f : r->vol) {
    VkCommandPoolCreateInfo cp{ VK_STRUCTURE_TYPE_COMMAND_POOL_CREATE_INFO }; cp.queueFamilyIndex = r->famille; VK(vkCreateCommandPool(r->d, &cp, nullptr, &f.pool));
    VkCommandBufferAllocateInfo ca{ VK_STRUCTURE_TYPE_COMMAND_BUFFER_ALLOCATE_INFO }; ca.commandPool = f.pool; ca.commandBufferCount = 1; VK(vkAllocateCommandBuffers(r->d, &ca, &f.cmd));
    VkFenceCreateInfo fc{ VK_STRUCTURE_TYPE_FENCE_CREATE_INFO }; fc.flags = VK_FENCE_CREATE_SIGNALED_BIT; VK(vkCreateFence(r->d, &fc, nullptr, &f.fini)); VkSemaphoreCreateInfo sc{ VK_STRUCTURE_TYPE_SEMAPHORE_CREATE_INFO }; VK(vkCreateSemaphore(r->d, &sc, nullptr, &f.prete));
    VkQueryPoolCreateInfo qp{ VK_STRUCTURE_TYPE_QUERY_POOL_CREATE_INFO }; qp.queryType = VK_QUERY_TYPE_TIMESTAMP; qp.queryCount = 8; VK(vkCreateQueryPool(r->d, &qp, nullptr, &f.temps));
    // Mémoire de la carte directement accessible au processeur si elle existe (ReBAR), sinon mémoire partagée
    if (!tampon(r, &f.vue, sizeof(MxrVue), VK_BUFFER_USAGE_UNIFORM_BUFFER_BIT, VISIBLE | LOCALE, VISIBLE) || !tampon(r, &f.instances, (VkDeviceSize)r->c.max_objets * sizeof(MxrInstance), VK_BUFFER_USAGE_STORAGE_BUFFER_BIT, VISIBLE | LOCALE, VISIBLE) || !tampon(r, &f.lumieres, MXR_LUMIERES * sizeof(MxrLumiere), VK_BUFFER_USAGE_STORAGE_BUFFER_BIT, VISIBLE | LOCALE, VISIBLE) || !tampon(r, &f.visibles, (VkDeviceSize)r->c.max_visibles * 4, VK_BUFFER_USAGE_STORAGE_BUFFER_BIT, VISIBLE | LOCALE, VISIBLE)) return false;
    if (r->rt) { if (!tampon(r, &f.rayons, (VkDeviceSize)r->c.max_objets * sizeof(MxrRayon), VK_BUFFER_USAGE_ACCELERATION_STRUCTURE_BUILD_INPUT_READ_ONLY_BIT_KHR, VISIBLE | LOCALE, VISIBLE)) return false; Batir m = du_monde(r, f); if (!creer_as(r, m, r->c.max_objets, &f.monde, &f.brouillon)) return false; }
    VkDescriptorSetAllocateInfo da{ VK_STRUCTURE_TYPE_DESCRIPTOR_SET_ALLOCATE_INFO }; da.descriptorPool = r->jeux; da.descriptorSetCount = 1; da.pSetLayouts = &r->disposition; VK(vkAllocateDescriptorSets(r->d, &da, &f.jeu));
    VkDescriptorBufferInfo bi[3] = { { f.vue.b, 0, VK_WHOLE_SIZE }, { f.instances.b, 0, VK_WHOLE_SIZE }, { f.visibles.b, 0, VK_WHOLE_SIZE } }; VkDescriptorImageInfo ii[2] = { { r->compare, r->ombre.v, VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL }, { r->lisse, r->rt ? r->finale[&f - r->vol].v : r->lumiere.v, r->rt ? VK_IMAGE_LAYOUT_GENERAL : VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL } };
    const int k = (int)(&f - r->vol), z = 1 - k; VkDescriptorBufferInfo bj[3] = { { r->sommets.b, 0, VK_WHOLE_SIZE }, { r->indices.b, 0, VK_WHOLE_SIZE }, { r->table.b, 0, VK_WHOLE_SIZE } }; VkDescriptorImageInfo ij[13]; { const Image* im[13] = { &r->position[k], &r->position[z], &r->normale[k], &r->normale[z], &r->matiere, &r->indirect[k], &r->indirect[z], &r->moments[k], &r->moments[z], &r->filtre[0], &r->filtre[1], &r->reflet[k], &r->lumiere }; for (int i = 0; i < 13; i++) ij[i] = { VK_NULL_HANDLE, im[i]->v, VK_IMAGE_LAYOUT_GENERAL }; }
    VkWriteDescriptorSetAccelerationStructureKHR wa{ VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET_ACCELERATION_STRUCTURE_KHR, nullptr, 1, &f.monde.a };
    VkDescriptorBufferInfo bl{ f.lumieres.b, 0, VK_WHOLE_SIZE }; const VkDescriptorImageInfo ik[4] = { { VK_NULL_HANDLE, r->reflet[z].v, VK_IMAGE_LAYOUT_GENERAL }, { VK_NULL_HANDLE, r->finale[k].v, VK_IMAGE_LAYOUT_GENERAL }, { r->s_photo, r->finale[z].v, VK_IMAGE_LAYOUT_GENERAL }, { VK_NULL_HANDLE, r->guide.v, VK_IMAGE_LAYOUT_GENERAL } }; VkWriteDescriptorSet w[27]{}; for (uint32_t i = 0; i < NB; i++) { w[i] = { VK_STRUCTURE_TYPE_WRITE_DESCRIPTOR_SET }; w[i].dstSet = f.jeu; w[i].dstBinding = b[i].binding; w[i].descriptorCount = 1; w[i].descriptorType = b[i].descriptorType; if (i == LAMPES) w[i].pBufferInfo = &bl; else if (i > 22) w[i].pImageInfo = &ik[i - 23]; else if (i < 3) w[i].pBufferInfo = &bi[i]; else if (i < 5) w[i].pImageInfo = &ii[i - 3]; else if (i == 5) w[i].pNext = &wa; else if (i < 9) w[i].pBufferInfo = &bj[i - 6]; else w[i].pImageInfo = &ij[i - 9]; }
    vkUpdateDescriptorSets(r->d, NB, w, 0, nullptr);
  }
  const VkFormat L = VK_FORMAT_R16G16B16A16_SFLOAT, P = VK_FORMAT_D32_SFLOAT, NON = VK_FORMAT_UNDEFINED;
#define S(x) x, sizeof(x)
  if (r->rt && (!vider_images_rayons(r) || !pipeline(r, { S(spv_objet_vert), S(spv_objet_rt_frag), true, true, L, P, VK_COMPARE_OP_GREATER_OR_EQUAL, true, false, true }, &r->p_objet_rt) || !pipeline(r, { S(spv_objet_vert), nullptr, 0, true, true, L, P, VK_COMPARE_OP_GREATER, true, false, true }, &r->p_avant) || !pipeline(r, { S(spv_objet_vert), S(spv_objet_rt_frag), true, true, L, P, VK_COMPARE_OP_GREATER, true, false, true, true }, &r->p_objet_rt_masque) || !pipeline(r, { S(spv_plein_vert), S(spv_ciel_frag), false, false, L, P, VK_COMPARE_OP_EQUAL, false, false, true }, &r->p_ciel_rt)
    || !calcul(r, S(spv_indirect_comp), &r->c_indirect) || !calcul(r, S(spv_filtre_comp), &r->c_filtre) || !calcul(r, S(spv_compose_comp), &r->c_compose) || !calcul(r, S(spv_lisse_comp), &r->c_lisse))) return false;
  return pipeline(r, { S(spv_ombre_vert), nullptr, 0, true, false, NON, P, VK_COMPARE_OP_LESS, true, true }, &r->p_ombre) && pipeline(r, { S(spv_ombre_masque_vert), S(spv_ombre_masque_frag), true, false, NON, P, VK_COMPARE_OP_LESS, true, true, false, true }, &r->p_ombre_masque) && pipeline(r, { S(spv_objet_vert), S(spv_objet_frag), true, true, L, P, VK_COMPARE_OP_GREATER, true, false, false, true }, &r->p_objet_masque) && pipeline(r, { S(spv_objet_vert), S(spv_objet_frag), true, true, L, P, VK_COMPARE_OP_GREATER, true, false }, &r->p_objet)
    && pipeline(r, { S(spv_plein_vert), S(spv_ciel_frag), false, false, L, P, VK_COMPARE_OP_EQUAL, false, false }, &r->p_ciel) && pipeline(r, { S(spv_plein_vert), S(spv_image_frag), false, false, r->format, NON, VK_COMPARE_OP_ALWAYS, false, false }, &r->p_image);
#undef S
}

extern "C" {
uint32_t mxr_version(void) { return MXR_VERSION; }
const char* mxr_erreur(void) { return g_erreur.c_str(); }
const char* mxr_carte(const MxrRendu* r) { return r->prop.deviceName; }

MxrRendu* mxr_creer(const MxrConfig* c) {
  g_erreur.clear(); g_defauts = 0; if (!c || !c->largeur || !c->hauteur || !c->max_objets || !c->max_visibles || !c->ombre_taille) { echec("réglages incomplets"); return nullptr; }
  auto* r = new MxrRendu; r->c = *c;
  SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
  WNDCLASSW k{}; k.lpfnWndProc = proc; k.hInstance = GetModuleHandleW(nullptr); k.lpszClassName = L"MaxyNatif"; k.hCursor = LoadCursorW(nullptr, IDC_ARROW); RegisterClassW(&k);
  r->fenetre = CreateWindowExW(0, k.lpszClassName, L"MaxyEngine natif", WS_POPUP | (c->cachee ? 0u : WS_VISIBLE), 0, 0, (int)c->largeur, (int)c->hauteur, nullptr, nullptr, k.hInstance, nullptr);
  if (!r->fenetre) { echec("la fenêtre n'a pas pu s'ouvrir"); delete r; return nullptr; } SetWindowLongPtrW(r->fenetre, GWLP_USERDATA, (LONG_PTR)r);
  if (!ouvrir_vulkan(r) || !ouvrir_chaine(r) || !preparer(r)) { std::string e = g_erreur; mxr_detruire(r); g_erreur = e; return nullptr; }
  return r;
}
void mxr_detruire(MxrRendu* r) {
  if (!r) return;
  if (r->d) {
    vkDeviceWaitIdle(r->d);
    if (r->n_etapes) { const char* noms[7] = { "structure", "surfaces", "rayons", "filtre", "assemblage", "lissage", "affichage" }; for (int i = 0; i < 7; i++) fprintf(stderr, "%s %.2f ms%s", noms[i], r->somme_etapes[i] / r->n_etapes, i < 6 ? ", " : "\n"); }
    for (auto& f : r->vol) { libere(r, &f.vue); libere(r, &f.instances); libere(r, &f.visibles); libere(r, &f.rayons); libere(r, &f.lumieres); libere(r, &f.brouillon); libere(r, &f.monde); if (f.temps) vkDestroyQueryPool(r->d, f.temps, nullptr); if (f.prete) vkDestroySemaphore(r->d, f.prete, nullptr); if (f.fini) vkDestroyFence(r->d, f.fini, nullptr); if (f.pool) vkDestroyCommandPool(r->d, f.pool, nullptr); }
    for (auto p : { r->p_ombre, r->p_objet, r->p_ciel, r->p_image, r->p_objet_rt, r->p_ciel_rt, r->c_indirect, r->c_filtre, r->c_compose, r->c_lisse, r->p_ombre_masque, r->p_objet_masque, r->p_objet_rt_masque, r->p_avant }) if (p) vkDestroyPipeline(r->d, p, nullptr);
    if (r->plan) vkDestroyPipelineLayout(r->d, r->plan, nullptr); if (r->jeux) vkDestroyDescriptorPool(r->d, r->jeux, nullptr); if (r->disposition) vkDestroyDescriptorSetLayout(r->d, r->disposition, nullptr);
    if (r->jeux2) vkDestroyDescriptorPool(r->d, r->jeux2, nullptr); if (r->disposition2) vkDestroyDescriptorSetLayout(r->d, r->disposition2, nullptr); for (auto x : r->repete) if (x) vkDestroySampler(r->d, x, nullptr); if (r->s_photo) vkDestroySampler(r->d, r->s_photo, nullptr); for (auto& t : r->textures) libere(r, &t); libere(r, &r->photo); libere(r, &r->matieres);
    if (r->lisse) vkDestroySampler(r->d, r->lisse, nullptr); if (r->compare) vkDestroySampler(r->d, r->compare, nullptr);
    for (auto& m : r->maillages) libere(r, &m.bas); libere(r, &r->table); for (int k = 0; k < 2; k++) for (auto* i : { &r->position[k], &r->normale[k], &r->indirect[k], &r->moments[k], &r->filtre[k], &r->reflet[k], &r->finale[k] }) libere(r, i); libere(r, &r->matiere); libere(r, &r->guide);
    libere(r, &r->sommets); libere(r, &r->indices); libere(r, &r->lecture); libere(r, &r->lumiere); libere(r, &r->profondeur); libere(r, &r->ombre);
    for (auto s : r->dessinees) if (s) vkDestroySemaphore(r->d, s, nullptr); for (auto v : r->vues) if (v) vkDestroyImageView(r->d, v, nullptr); if (r->chaine) vkDestroySwapchainKHR(r->d, r->chaine, nullptr);
    vkDestroyDevice(r->d, nullptr);
  }
  if (r->surface) vkDestroySurfaceKHR(r->instance, r->surface, nullptr); if (r->messager) vkDestroyDebugUtilsMessengerEXT(r->instance, r->messager, nullptr); if (r->instance) vkDestroyInstance(r->instance, nullptr);
  if (r->fenetre) { SetWindowLongPtrW(r->fenetre, GWLP_USERDATA, 0); DestroyWindow(r->fenetre); } if (r->dll) FreeLibrary(r->dll);
  if (g_defauts) fprintf(stderr, "[validation] %u messages au total\n", g_defauts);
  delete r;
}

int32_t mxr_maillage(MxrRendu* r, const MxrSommet* s, uint32_t ns, const uint32_t* ix, uint32_t ni, uint32_t options) {
  if (r->ouverte) { echec("mxr_maillage : pas pendant une image"); return -1; }
  if (!s || !ix || !ns || !ni || ni % 3) { echec("maillage vide ou incomplet"); return -1; }
  if (r->n_sommets + (uint64_t)ns > MAX_SOMMETS || r->n_indices + (uint64_t)ni > MAX_INDICES || r->maillages.size() >= MAX_MAILLAGES) { echec("trop de sommets"); return -1; }
  for (uint32_t i = 0; i < ni; i++) if (ix[i] >= ns) { echec("indice %u hors du maillage", ix[i]); return -1; }
  Tampon t; VkDeviceSize a = (VkDeviceSize)ns * sizeof(MxrSommet), b = (VkDeviceSize)ni * 4;
  auto envoyer = [&]() -> bool {
    if (!tampon(r, &t, a + b, VK_BUFFER_USAGE_TRANSFER_SRC_BIT, VISIBLE, VISIBLE)) return false; memcpy(t.p, s, a); memcpy((char*)t.p + a, ix, b);
    VK(vkDeviceWaitIdle(r->d)); auto& f = r->vol[r->n]; VK(vkResetCommandPool(r->d, f.pool, 0)); VkCommandBufferBeginInfo bi{ VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO }; VK(vkBeginCommandBuffer(f.cmd, &bi));
    VkBufferCopy c1{ 0, r->n_sommets * (VkDeviceSize)sizeof(MxrSommet), a }, c2{ a, r->n_indices * (VkDeviceSize)4, b }; vkCmdCopyBuffer(f.cmd, t.b, r->sommets.b, 1, &c1); vkCmdCopyBuffer(f.cmd, t.b, r->indices.b, 1, &c2); VK(vkEndCommandBuffer(f.cmd));
    VkCommandBufferSubmitInfo ci{ VK_STRUCTURE_TYPE_COMMAND_BUFFER_SUBMIT_INFO }; ci.commandBuffer = f.cmd; VkSubmitInfo2 su{ VK_STRUCTURE_TYPE_SUBMIT_INFO_2 }; su.commandBufferInfoCount = 1; su.pCommandBufferInfos = &ci; VK(vkQueueSubmit2(r->file, 1, &su, VK_NULL_HANDLE)); VK(vkQueueWaitIdle(r->file)); return true;
  };
  bool ok = envoyer(); libere(r, &t); if (!ok) return -1;
  Maillage m{ r->n_indices, ni, (int32_t)r->n_sommets, options, {} };
  if (r->rt) { uint32_t* t4 = (uint32_t*)r->table.p + 4 * r->maillages.size(); t4[0] = m.premier_indice; t4[1] = (uint32_t)m.base; Tampon br; Batir g = du_maillage(r, m, ns); bool bon = creer_as(r, g, ni / 3, &m.bas, &br) && commandes(r, [&](VkCommandBuffer cmd) { batir(r, cmd, g, ni / 3, m.bas, br); tout_attend(cmd); }); libere(r, &br); if (!bon) { libere(r, &m.bas); return -1; } }
  r->maillages.push_back(m); r->n_sommets += ns; r->n_indices += ni; return (int32_t)r->maillages.size() - 1;
}

int32_t mxr_texture(MxrRendu* r, const uint8_t* o, uint32_t n, uint32_t options) {
  if (r->ouverte) { echec("mxr_texture : pas pendant une image"); return -1; } if (r->textures.size() >= MAX_TEXTURES) { echec("trop d'images (%u au plus)", MAX_TEXTURES); return -1; }
  int l = 0, h = 0, k = 0; stbi_uc* p = o && n <= INT32_MAX ? stbi_load_from_memory(o, (int)n, &l, &h, &k, 4) : nullptr; if (!p) { echec("image illisible : %s", o ? stbi_failure_reason() : "vide"); return -1; }
  Image t; bool ok = envoyer_image(r, &t, options & MXR_SRGB ? VK_FORMAT_R8G8B8A8_SRGB : VK_FORMAT_R8G8B8A8_UNORM, (uint32_t)l, (uint32_t)h, p, (VkDeviceSize)l * h * 4); stbi_image_free(p); if (!ok) return -1;
  auto mode = [&](uint32_t miroir, uint32_t bord) { return options & miroir ? 1 : options & bord ? 2 : 0; }; uint32_t i = (uint32_t)r->textures.size(); r->textures.push_back(t); range_image(r, 2, i, t.v, r->repete[mode(MXR_MIROIR_U, MXR_BORD_U) + 3 * mode(MXR_MIROIR_V, MXR_BORD_V)]); return (int32_t)i;
}
int32_t mxr_matiere(MxrRendu* r, const MxrMatiere* m) {
  if (r->ouverte) { echec("mxr_matiere : pas pendant une image"); return -1; } if (!m || r->n_matieres >= MAX_MATIERES) { echec("trop de matières (%u au plus)", MAX_MATIERES); return -1; }
  for (int32_t t : { m->couleur, m->relief, m->rugosite, m->metal, m->occlusion, m->emission }) if (t < -1 || t >= (int32_t)r->textures.size()) { echec("matière : image %d inconnue", (int)t); return -1; }
  memcpy((MxrMatiere*)r->matieres.p + r->n_matieres, m, sizeof *m); return (int32_t)r->n_matieres++;
}
int32_t mxr_ciel(MxrRendu* r, const uint8_t* o, uint32_t n, MxrSoleilPhoto* s) {
  if (r->ouverte) { echec("mxr_ciel : pas pendant une image"); return -1; } int l = 0, h = 0, k = 0; float* p = o && n <= INT32_MAX && stbi_is_hdr_from_memory(o, (int)n) ? stbi_loadf_from_memory(o, (int)n, &l, &h, &k, 3) : nullptr; if (!p) { echec("ciel illisible : fichier .hdr attendu"); return -1; }
  // Même recherche du soleil que loadSky dans renderer/sc3d-core.js : le point le plus lumineux au-dessus de l'horizon.
  double somme = 0; uint32_t nb = 0; float haut = 0; int ou = 0; const int pas = std::max(1, (l + 512) / 1024); for (int y = 0; y < (h + 1) / 2; y += pas) for (int x = 0; x < l; x += pas) { const float* c = p + 3 * ((size_t)y * l + x); float e = std::min(c[0], 65504.0f) * 0.2126f + std::min(c[1], 65504.0f) * 0.7152f + std::min(c[2], 65504.0f) * 0.0722f; somme += std::min(e, 20.0f); nb++; if (e > haut) { haut = e; ou = y * l + x; } }
  if (s) { const float PI = 3.14159265f, el = (0.5f - (ou / l + 0.5f) / h) * PI, az = ((ou % l + 0.5f) / l - 0.5f) * 2 * PI; const float* c = p + 3 * (size_t)ou; float m = std::max({ c[0], c[1], c[2], 1e-6f }); *s = { { cosf(el) * cosf(az), sinf(el), cosf(el) * sinf(az) }, haut, { 0.35f + 0.65f * c[0] / m, 0.35f + 0.65f * c[1] / m, 0.35f + 0.65f * c[2] / m }, (float)(somme / std::max(1u, nb)) }; }
  // Éclat limité à 16 : la lumière du soleil vient de sa lampe, qui fait les ombres.
  std::vector<uint16_t> d((size_t)l * h * 4); for (size_t i = 0; i < (size_t)l * h; i++) { for (int c = 0; c < 3; c++) d[i * 4 + c] = demi(std::min(p[i * 3 + c], 16.0f)); d[i * 4 + 3] = 0x3c00; } stbi_image_free(p);
  Image t; if (!envoyer_image(r, &t, VK_FORMAT_R16G16B16A16_SFLOAT, (uint32_t)l, (uint32_t)h, d.data(), d.size() * 2)) return -1; libere(r, &r->photo); r->photo = t; range_image(r, 1, 0, t.v, r->s_photo); return 0;
}

static bool commencer(MxrRendu* r, MxrTampons* t) {
  if (r->ouverte) return echec("mxr_commencer appelé deux fois de suite");
  MSG m; while (PeekMessageW(&m, nullptr, 0, 0, PM_REMOVE)) { TranslateMessage(&m); DispatchMessageW(&m); }
  auto& f = r->vol[r->n]; double t0 = maintenant(); VK(vkWaitForFences(r->d, 1, &f.fini, VK_TRUE, UINT64_MAX));
  if (f.mesure) { uint64_t q[3]; if (vkGetQueryPoolResults(r->d, f.temps, 0, 3, sizeof q, q, 8, VK_QUERY_RESULT_64_BIT) == VK_SUCCESS) { double k = r->prop.limits.timestampPeriod * 1e-6; r->stats.gpu_ombre_ms = (q[1] - q[0]) * k; r->stats.gpu_ms = (q[2] - q[0]) * k; r->stats.dessins = f.dessins; r->stats.triangles = f.triangles; }
    uint64_t e[8]; if (r->etapes && r->rt && vkGetQueryPoolResults(r->d, f.temps, 0, 8, sizeof e, e, 8, VK_QUERY_RESULT_64_BIT) == VK_SUCCESS) { const int o[8] = { 0, 3, 1, 4, 5, 6, 7, 2 }; for (int i = 0; i < 7; i++) r->somme_etapes[i] += (e[o[i + 1]] - e[o[i]]) * r->prop.limits.timestampPeriod * 1e-6; r->n_etapes++; } }
  VkResult ok = vkAcquireNextImageKHR(r->d, r->chaine, UINT64_MAX, f.prete, VK_NULL_HANDLE, &r->courante); if (ok != VK_SUCCESS && ok != VK_SUBOPTIMAL_KHR) return echec("image d'écran perdue : erreur Vulkan %d", (int)ok);
  r->attente = maintenant() - t0; VK(vkResetFences(r->d, 1, &f.fini)); VK(vkResetCommandPool(r->d, f.pool, 0));
  *t = { (MxrInstance*)f.instances.p, (uint32_t*)f.visibles.p, (MxrRayon*)f.rayons.p, (MxrLumiere*)f.lumieres.p, r->n, r->fermer }; r->ouverte = true; return true;
}
int32_t mxr_commencer(MxrRendu* r, MxrTampons* t) { return commencer(r, t) ? 0 : -1; }

static void lots(MxrRendu* r, EnVol& f, const MxrLot* l, uint32_t n, uint32_t passe, VkPipeline plein, VkPipeline troue) {
  for (uint32_t tour = 0; tour < 2; tour++) { uint32_t faces = ~0u;      // d'abord les surfaces pleines, puis celles qui ont des trous
    for (uint32_t i = 0; i < n; i++) { if (l[i].passe != passe || !l[i].nombre) continue; const Maillage& m = r->maillages[l[i].maillage]; if ((m.options & MXR_MASQUE) != tour || !(tour ? troue : plein)) continue;
      if (faces == ~0u) vkCmdBindPipeline(f.cmd, VK_PIPELINE_BIND_POINT_GRAPHICS, tour ? troue : plein); uint32_t c = m.options & MXR_DOUBLE_FACE ? VK_CULL_MODE_NONE : VK_CULL_MODE_BACK_BIT; if (c != faces) vkCmdSetCullMode(f.cmd, faces = c);
      vkCmdDrawIndexed(f.cmd, m.n_indices, l[i].nombre, m.premier_indice, m.base, l[i].premier); f.dessins++; f.triangles += (uint64_t)m.n_indices / 3 * l[i].nombre; } }
}
static bool finir(MxrRendu* r, const MxrVue* vue, const MxrLot* l, uint32_t n, uint32_t n_objets) {
  if (n_objets > r->c.max_objets) return echec("trop d'objets"); if (vue->nombres[0] > MXR_LUMIERES) return echec("trop de lumières locales"); if (vue->ciel_photo[0] > 0 && !r->photo.i) return echec("ciel photographique demandé sans mxr_ciel");
  if (!r->ouverte) return echec("mxr_finir sans mxr_commencer");
  for (uint32_t i = 0; i < n; i++) if (l[i].maillage >= r->maillages.size() || (uint64_t)l[i].premier + l[i].nombre > r->c.max_visibles) return echec("lot %u hors limites", i);
  double t0 = maintenant(); auto& f = r->vol[r->n]; MxrVue v2 = *vue;
  if (r->rt) { auto halton = [](uint32_t i, uint32_t b) { float x = 0, k = 1; while (i) { k /= (float)b; x += k * (float)(i % b); i /= b; } return x - 0.5f; }; const uint32_t i = r->compte % 32 + 1; const float jx = 2 * halton(i, 2) / (float)r->taille.width, jy = 2 * halton(i, 3) / (float)r->taille.height; for (int c = 0; c < 4; c++) { v2.vue_projection[c * 4] += jx * v2.vue_projection[c * 4 + 3]; v2.vue_projection[c * 4 + 1] += jy * v2.vue_projection[c * 4 + 3]; } }
  memcpy(f.vue.p, &v2, sizeof v2); f.dessins = 0; f.triangles = 0;
  VkCommandBufferBeginInfo b{ VK_STRUCTURE_TYPE_COMMAND_BUFFER_BEGIN_INFO }; b.flags = VK_COMMAND_BUFFER_USAGE_ONE_TIME_SUBMIT_BIT; VK(vkBeginCommandBuffer(f.cmd, &b)); VkCommandBuffer cmd = f.cmd;
  vkCmdResetQueryPool(cmd, f.temps, 0, 8); vkCmdWriteTimestamp2(cmd, VK_PIPELINE_STAGE_2_TOP_OF_PIPE_BIT, f.temps, 0);
  const VkDescriptorSet jj[2] = { f.jeu, r->jeu2 }; vkCmdBindDescriptorSets(cmd, VK_PIPELINE_BIND_POINT_GRAPHICS, r->plan, 0, 2, jj, 0, nullptr); VkDeviceSize zero = 0; vkCmdBindVertexBuffers(cmd, 0, 1, &r->sommets.b, &zero); vkCmdBindIndexBuffer(cmd, r->indices.b, 0, VK_INDEX_TYPE_UINT32);
  auto cadre = [&](uint32_t w, uint32_t h) { VkViewport v{ 0, 0, (float)w, (float)h, 0, 1 }; VkRect2D s{ { 0, 0 }, { w, h } }; vkCmdSetViewport(cmd, 0, 1, &v); vkCmdSetScissor(cmd, 0, 1, &s); };
  auto passe = [&](VkImageView coul, VkAttachmentLoadOp charge, VkImageView prof, float vide, bool garde, uint32_t w, uint32_t h) {
    VkRenderingAttachmentInfo c{ VK_STRUCTURE_TYPE_RENDERING_ATTACHMENT_INFO }; c.imageView = coul; c.imageLayout = VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL; c.loadOp = charge; c.storeOp = VK_ATTACHMENT_STORE_OP_STORE;
    VkRenderingAttachmentInfo d{ VK_STRUCTURE_TYPE_RENDERING_ATTACHMENT_INFO }; d.imageView = prof; d.imageLayout = VK_IMAGE_LAYOUT_DEPTH_ATTACHMENT_OPTIMAL; d.loadOp = VK_ATTACHMENT_LOAD_OP_CLEAR; d.storeOp = garde ? VK_ATTACHMENT_STORE_OP_STORE : VK_ATTACHMENT_STORE_OP_DONT_CARE; d.clearValue.depthStencil.depth = vide;
    VkRenderingInfo i{ VK_STRUCTURE_TYPE_RENDERING_INFO }; i.renderArea.extent = { w, h }; i.layerCount = 1; i.colorAttachmentCount = coul != VK_NULL_HANDLE; i.pColorAttachments = &c; if (prof) i.pDepthAttachment = &d; vkCmdBeginRendering(cmd, &i); cadre(w, h);
  };
  const auto C = VK_IMAGE_ASPECT_COLOR_BIT, P = VK_IMAGE_ASPECT_DEPTH_BIT; const auto RIEN = VK_IMAGE_LAYOUT_UNDEFINED, LU = VK_IMAGE_LAYOUT_SHADER_READ_ONLY_OPTIMAL, CO = VK_IMAGE_LAYOUT_COLOR_ATTACHMENT_OPTIMAL, PR = VK_IMAGE_LAYOUT_DEPTH_ATTACHMENT_OPTIMAL;
  const VkPipelineStageFlags2 EP = VK_PIPELINE_STAGE_2_EARLY_FRAGMENT_TESTS_BIT | VK_PIPELINE_STAGE_2_LATE_FRAGMENT_TESTS_BIT, EF = VK_PIPELINE_STAGE_2_FRAGMENT_SHADER_BIT, EC = VK_PIPELINE_STAGE_2_COLOR_ATTACHMENT_OUTPUT_BIT;
  const VkAccessFlags2 AP = VK_ACCESS_2_DEPTH_STENCIL_ATTACHMENT_WRITE_BIT | VK_ACCESS_2_DEPTH_STENCIL_ATTACHMENT_READ_BIT, AC = VK_ACCESS_2_COLOR_ATTACHMENT_WRITE_BIT, AL = VK_ACCESS_2_SHADER_SAMPLED_READ_BIT;

  if (r->rt) image_rayons(r, f, vue, l, n, n_objets); else {
  barriere(cmd, r->ombre.i, P, RIEN, PR, EF, AL, EP, AP); passe(VK_NULL_HANDLE, VK_ATTACHMENT_LOAD_OP_DONT_CARE, r->ombre.v, 1, true, r->c.ombre_taille, r->c.ombre_taille);
  lots(r, f, l, n, 1, r->p_ombre, r->p_ombre_masque); vkCmdEndRendering(cmd); barriere(cmd, r->ombre.i, P, PR, LU, EP, AP, EF, AL); vkCmdWriteTimestamp2(cmd, VK_PIPELINE_STAGE_2_ALL_COMMANDS_BIT, f.temps, 1);

  barriere(cmd, r->lumiere.i, C, RIEN, CO, EF, AL, EC, AC); barriere(cmd, r->profondeur.i, P, RIEN, PR, EP, AP, EP, AP); passe(r->lumiere.v, VK_ATTACHMENT_LOAD_OP_DONT_CARE, r->profondeur.v, 0, false, r->taille.width, r->taille.height);
  lots(r, f, l, n, 0, r->p_objet, r->p_objet_masque); vkCmdBindPipeline(cmd, VK_PIPELINE_BIND_POINT_GRAPHICS, r->p_ciel); vkCmdDraw(cmd, 3, 1, 0, 0); vkCmdEndRendering(cmd); barriere(cmd, r->lumiere.i, C, CO, LU, EC, AC, EF, AL);
  }

  VkImage ecran = r->images[r->courante]; barriere(cmd, ecran, C, RIEN, CO, EC, 0, EC, AC); passe(r->vues[r->courante], VK_ATTACHMENT_LOAD_OP_DONT_CARE, VK_NULL_HANDLE, 0, false, r->taille.width, r->taille.height);
  vkCmdBindPipeline(cmd, VK_PIPELINE_BIND_POINT_GRAPHICS, r->p_image); vkCmdDraw(cmd, 3, 1, 0, 0); vkCmdEndRendering(cmd);
  bool photo = !r->capture.empty(); const auto SRC = VK_IMAGE_LAYOUT_TRANSFER_SRC_OPTIMAL, MONTRE = VK_IMAGE_LAYOUT_PRESENT_SRC_KHR;
  if (photo) {
    if (!r->lecture.b && !tampon(r, &r->lecture, (VkDeviceSize)r->taille.width * r->taille.height * 4, VK_BUFFER_USAGE_TRANSFER_DST_BIT, VISIBLE | VK_MEMORY_PROPERTY_HOST_CACHED_BIT, VISIBLE)) return false;
    barriere(cmd, ecran, C, CO, SRC, EC, AC, VK_PIPELINE_STAGE_2_COPY_BIT, VK_ACCESS_2_TRANSFER_READ_BIT); VkBufferImageCopy c{}; c.imageSubresource = { C, 0, 0, 1 }; c.imageExtent = { r->taille.width, r->taille.height, 1 }; vkCmdCopyImageToBuffer(cmd, ecran, SRC, r->lecture.b, 1, &c);
    barriere(cmd, ecran, C, SRC, MONTRE, VK_PIPELINE_STAGE_2_COPY_BIT, 0, VK_PIPELINE_STAGE_2_NONE, 0);
  } else barriere(cmd, ecran, C, CO, MONTRE, EC, AC, VK_PIPELINE_STAGE_2_NONE, 0);
  vkCmdWriteTimestamp2(cmd, VK_PIPELINE_STAGE_2_ALL_COMMANDS_BIT, f.temps, 2); VK(vkEndCommandBuffer(cmd));

  VkSemaphoreSubmitInfo a{ VK_STRUCTURE_TYPE_SEMAPHORE_SUBMIT_INFO }; a.semaphore = f.prete; a.stageMask = EC; VkSemaphoreSubmitInfo s = a; s.semaphore = r->dessinees[r->courante]; s.stageMask = VK_PIPELINE_STAGE_2_ALL_COMMANDS_BIT;
  VkCommandBufferSubmitInfo ci{ VK_STRUCTURE_TYPE_COMMAND_BUFFER_SUBMIT_INFO }; ci.commandBuffer = cmd; VkSubmitInfo2 su{ VK_STRUCTURE_TYPE_SUBMIT_INFO_2 }; su.waitSemaphoreInfoCount = 1; su.pWaitSemaphoreInfos = &a; su.commandBufferInfoCount = 1; su.pCommandBufferInfos = &ci; su.signalSemaphoreInfoCount = 1; su.pSignalSemaphoreInfos = &s;
  VK(vkQueueSubmit2(r->file, 1, &su, f.fini)); f.mesure = true; r->stats.commandes_ms = maintenant() - t0;
  VkPresentInfoKHR p{ VK_STRUCTURE_TYPE_PRESENT_INFO_KHR }; p.waitSemaphoreCount = 1; p.pWaitSemaphores = &r->dessinees[r->courante]; p.swapchainCount = 1; p.pSwapchains = &r->chaine; p.pImageIndices = &r->courante; VkResult ok = vkQueuePresentKHR(r->file, &p); if (ok != VK_SUCCESS && ok != VK_SUBOPTIMAL_KHR) return echec("affichage refusé : erreur Vulkan %d", (int)ok);
  r->ouverte = false; r->stats.attente_ms = r->attente; r->n = (r->n + 1) % MXR_IMAGES_EN_VOL;
  if (photo) {
    VK(vkQueueWaitIdle(r->file)); uint32_t w = r->taille.width, h = r->taille.height; FILE* o = fopen(r->capture.c_str(), "wb"); if (!o) return echec("capture impossible : %s", r->capture.c_str());
    BITMAPFILEHEADER bf{}; BITMAPINFOHEADER bh{}; bf.bfType = 0x4d42; bf.bfOffBits = sizeof bf + sizeof bh; bf.bfSize = bf.bfOffBits + w * h * 4; bh.biSize = sizeof bh; bh.biWidth = (LONG)w; bh.biHeight = -(LONG)h; bh.biPlanes = 1; bh.biBitCount = 32;
    fwrite(&bf, sizeof bf, 1, o); fwrite(&bh, sizeof bh, 1, o); fwrite(r->lecture.p, 4, (size_t)w * h, o); fclose(o); r->capture.clear();
  }
  return true;
}
int32_t mxr_finir(MxrRendu* r, const MxrVue* vue, const MxrLot* l, uint32_t n, uint32_t n_objets) { return finir(r, vue, l, n, n_objets) ? 0 : -1; }
uint64_t mxr_bas(const MxrRendu* r, int32_t m) { return r->rt && m >= 0 && (size_t)m < r->maillages.size() ? r->maillages[m].bas.adresse : 0; }
void mxr_stats(const MxrRendu* r, MxrStats* s) { *s = r->stats; }
int32_t mxr_capture(MxrRendu* r, const char* f) { if (!f || !*f) return -1; r->capture = f; return 0; }
}
